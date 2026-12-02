import type { Request, Response } from "express";
import { getAllListings ,createListing,getListingById,updateListing} from "../services/listingService.js";
import { createListingSchema,updateListingSchema} from "../schemas/listingSchema.js";
import { success, z} from "zod";

const idSchema = z.uuid();

export const getAllListingsController = async(req:Request,res:Response) =>{
    
try{
    const listings = await getAllListings()
    res.status(200).json({
         success: true,
      count: listings.length,
        listings:listings

    })
}catch (err) {
  console.error("Failed to fetch listings:", err);

  return res.status(500).json({
    success: false,
    message: "Unable to fetch listings"
  });
}
        
    
}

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
            console.error("Failed to create listing:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to create listing"
    });

    }

}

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

    const ownderID = req.authUserId;
    if(!ownderID){
        return res.status(401).json({
            message:'Ownder ID not found'
        })
    }
    const updateListingsFunc = await updateListing(id,ownderID,validatedData)


    
}catch(error){
return res.status(500).json({
      success: false,
      message: "Unable see listing"
})
}
}