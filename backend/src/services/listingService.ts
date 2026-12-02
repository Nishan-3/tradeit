import {pool} from '../config/db.js';
import type { CreateListingInput,UpdateListingInput,updateListingSchema } from '../schemas/listingSchema.js';

export async function getAllListings() {
        const result = await pool.query(`
      SELECT id, title, description, price,
             listing_type, status, created_at
      FROM listings
      WHERE status = 'ACTIVE'
      ORDER BY created_at DESC
    `);

    return result.rows

}

export async function createListing(ownnerId:string,data:CreateListingInput) {

    const {
      title,
      description,
      price,
      listing_type
    } =data;

        const dbResult = await pool.query(
      `INSERT INTO listings
       (owner_id, title, description, price, listing_type)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [
        ownnerId,
        title,
        description ?? null,
        price ?? null,
        listing_type
      ]
    );
return dbResult.rows[0];
}



export async function getListingById(id:string){
    const result = await pool.query(`
        SELECT *
      FROM listings 
      WHERE id = $1 AND status = 'ACTIVE'
      `,[id])

    return result.rows[0] ??  null
}

export async function updateListing(id:string,ownderID:string,data:UpdateListingInput) {

    //here we will extract the datas 

    const{title,description,price,listing_type} = data
    

    //here we will use the COALESCE() of the sql 
    const result = await pool.query(`
        UPDATE listings
        SET 
        title =COALESCE($3,title),
        description = COALESCE($4,description),
        price = COALESCE($5,price),
        listing_type = COALESCE($6,listing_type),
        updated_at = NOW()
        WHERE id = $1
        AND owner_id=$2
        AND status = 'ACTIVE'
        RETURNING * `,
        [id,ownderID,title,description,price,listing_type])

    return result.rows[0] ?? null
}