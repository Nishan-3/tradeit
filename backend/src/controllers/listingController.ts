import type { Request, Response } from "express";
import { getAllListings ,createListing,getListingById,updateListing,deleteListing} from "../services/listingService.js";
import { createListingSchema,updateListingSchema} from "../schemas/listingSchema.js";
import { getOwnListings, InvalidListingUpdateError, ReservedListingError } from "../services/listingService.js";
import { marketplaceQuerySchema } from "../schemas/marketplaceSchema.js";
import { z } from "zod";

const idSchema = z.uuid();
export async function getAllListingsController(req: Request, res: Response) {
  const query = marketplaceQuerySchema.safeParse(req.query);
  if (!query.success) {
    return res.status(400).json({
      success: false, message: "Check your search filters.", errors: query.error.flatten()
    });
  }

  try {
    const result = await getAllListings(query.data);
    return res.json({ success: true, count: result.listings.length, ...result });
  } catch {
    console.error("Unable to search listings");
    return res.status(500).json({ success: false, message: "Unable to fetch listings." });
  }
}

export async function getOwnListingsController(req: Request, res: Response) {
  const ownerId = req.authUserId;
  if (!ownerId) {
    return res.status(401).json({ success: false, message: "Authentication required" });
  }

  try {
    const listings = await getOwnListings(ownerId);
    return res.status(200).json({ success: true, count: listings.length, listings });
  } catch (error) {
    console.error("Failed to fetch own listings");
    return res.status(500).json({ success: false, message: "Unable to fetch your listings" });
  }
}

// the controller responsible for creating the listings
export const createListingController = async(req:Request,res:Response) =>{
    try{
        const result = createListingSchema.safeParse(req.body)

        if (!result.success) {
      return res.status(400).json({
        success: false,
        errors: result.error.flatten()
      });
    }
    const owner_id = req.authUserId;

    if(!owner_id){
         return res.status(401).json({
    success: false,
    message: "Authentication required"
  });
    }
    const resultData = await createListing(owner_id,result.data)
 return res.status(201).json({
      success: true,
      listing:resultData
    });
    }catch(error){
            console.error("Failed to create listing");

    return res.status(500).json({
      success: false,
      message: "Unable to create listing"
    });

    }

}
//this is for the listings by id or individual one 
export const getListingByIdController = async(req:Request,res:Response) =>{
    // this tells weather our id is valid or not 
    try{
    const result =  z.uuid().safeParse(req.params.id)

    if (!result.success) {
  return res.status(400).json({
    success: false,
    message: "Invalid listing ID"
  });
}
    const id = result.data

    const listingData = await getListingById(id)
    
    if(!listingData){
        return res.status(404).json(
            {message:'No listing found of that id'}
        )
    }

    return res.status(200).json({
        'success':true,
        'listing':listingData
    })} catch(err){
        return res.status(500).json({
      success: false,
      message: "Unable see listing"
    });
    }

}

//// the controller responsible for updating the listings 
export const updateListingController = async(req:Request,res:Response)=>{
    try{
        //validate req.params.id
        const resultID =  z.uuid().safeParse(req.params.id)
        
        if (!resultID.success) {
  return res.status(400).json({
    success: false,
    message: "Invalid listing ID"
  });}
const id = resultID.data
  //validate req.body 

    const result = updateListingSchema.safeParse(req.body)
    if (!result.success) {
  return res.status(400).json({
    success: false,
    errors: result.error.flatten()
  });
}

    const validatedData = result.data

    //get owner id 

    const ownderId = req.authUserId;
    if(!ownderId){
        return res.status(401).json({
            message:'Authentication Required'
        })
    }
    const updatedListings = await updateListing(id,ownderId,validatedData)

    if(!updatedListings){
        return res.status(404).json({
            message:'Listing Not Found'
        })
    }

    return res.status(200).json({
        success:true,
        message:'Updated Successfully',
        listing:updatedListings
    })
    
}catch (error) {
  if (error instanceof InvalidListingUpdateError) {
    return res.status(400).json({
      success: false,
      message: error.message
    });
  }

  console.error("Failed to update listing");

  return res.status(500).json({
    success: false,
    message: "Unable to update listing"
  });
}
}

// the controller responsible for deletion 
export const deleteListingController = async (
  req: Request,
  res: Response
) => {
  try {
    // 1. Validate listing ID
    const result = idSchema.safeParse(req.params.id);

    if (!result.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid listing ID"
      });
    }

    const id = result.data;

    // 2. Check authenticated user
    const ownerId = req.authUserId;

    if (!ownerId) {
      return res.status(401).json({
        success: false,
        message: "Authentication required"
      });
    }

    // 3. Call service
    const deletedListing = await deleteListing(id, ownerId);

    // 4. Listing doesn't exist, isn't active, or isn't owned
    if (!deletedListing) {
      return res.status(404).json({
        success: false,
        message: "Listing not found"
      });
    }

    // 5. Successful removal
    return res.status(200).json({
      success: true,
      message: "Listing removed successfully",
      listing: deletedListing
    });

  } catch (error) {
    if (error instanceof ReservedListingError) {
      return res.status(409).json({ success: false, message: error.message });
    }
    console.error("Failed to remove listing");

    return res.status(500).json({
      success: false,
      message: "Unable to remove listing"
    });
  }
};