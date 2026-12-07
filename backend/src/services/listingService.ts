import {pool} from '../config/db.js';
import type { CreateListingInput,UpdateListingInput,updateListingSchema } from '../schemas/listingSchema.js';

import type { MarketplaceQuery } from "../schemas/marketplaceSchema.js";

export class ReservedListingError extends Error {}

export class InvalidListingUpdateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidListingUpdateError";
  }
}

const listingImages = `COALESCE(
  json_agg(json_build_object('id', image.id, 'image_url', image.image_url, 'position', image.position)
    ORDER BY image.position, image.id)
    FILTER (WHERE image.id IS NOT NULL),
  '[]'::json
) AS images`;

const marketplaceOrder = {
  newest: "created_at DESC, id DESC",
  oldest: "created_at ASC, id ASC",
  priceAsc: "price ASC NULLS LAST, id ASC",
  priceDesc: "price DESC NULLS LAST, id ASC"
};

export async function getAllListings(query: MarketplaceQuery) {
  // Escape LIKE metacharacters so keyword searches are literal substrings.
  const pattern = `%${query.q.replace(/[\\%_]/g, "\\$&")}%`;
  const order = marketplaceOrder[query.sort];
  const { rows } = await pool.query(
    `WITH matching AS NOT MATERIALIZED (
       SELECT l.id, l.created_at, l.price FROM listings l
       WHERE l.status = 'ACTIVE'
         AND NOT EXISTS (SELECT 1 FROM listing_reservations lr WHERE lr.listing_id = l.id)
         AND ($1 = '' OR (l.title || chr(1) || COALESCE(l.description, '')) ILIKE $2)
         AND ($3 = 'ALL' OR l.listing_type = $3)
         AND ($4::numeric IS NULL OR l.price >= $4)
         AND ($5::numeric IS NULL OR l.price <= $5)
     ), page AS (
       SELECT *, row_number() OVER (ORDER BY ${order}) AS position
       FROM (SELECT * FROM matching ORDER BY ${order} LIMIT $6 OFFSET $7) selected
     ), total AS (
       SELECT count(*)::int AS count FROM matching
     )
     SELECT l.id, l.title, l.description, l.price, l.listing_type, l.status, l.created_at, l.owner_id,
            COALESCE(seller.display_name, 'TradeIt member') AS seller_display_name,
            photos.images, total.count AS total
     FROM total
     LEFT JOIN page ON true
     LEFT JOIN listings l ON l.id = page.id
     LEFT JOIN profiles seller ON seller.user_id = l.owner_id
     LEFT JOIN LATERAL (
       SELECT ${listingImages} FROM listing_images image WHERE image.listing_id = l.id
     ) photos ON true
     ORDER BY page.position`,
    [query.q, pattern, query.type, query.minPrice ?? null, query.maxPrice ?? null,
      query.pageSize, (query.page - 1) * query.pageSize]
  );

  const total = rows[0]?.total ?? 0;
  const listings = rows.filter((row) => row.id !== null).map(({ total: _total, ...listing }) => listing);
  return {
    listings,
    pagination: { page: query.page, pageSize: query.pageSize, total, totalPages: Math.ceil(total / query.pageSize) }
  };
}

export async function getOwnListings(ownerId: string, visibility: "all" | "public" | "trade" = "all") {
  const result = await pool.query(
    `SELECT listing.id, listing.title, listing.description, listing.price,
            listing.listing_type, listing.status, listing.created_at, ${listingImages}
     FROM listings AS listing
     LEFT JOIN listing_images AS image ON image.listing_id = listing.id
     WHERE listing.owner_id = $1 AND listing.status = 'ACTIVE'
       AND ($2 <> 'trade' OR listing.listing_type IN ('TRADE', 'BOTH'))
       AND ($2 = 'all' OR NOT EXISTS (SELECT 1 FROM listing_reservations WHERE listing_id = listing.id))
     GROUP BY listing.id
     ORDER BY listing.created_at DESC, listing.id DESC`,
    [ownerId, visibility]
  );

  return result.rows;
}

// the service to create the listing 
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

//this is to get the listing by id :service

export async function getListingById(id:string){
    const result = await pool.query(`
      SELECT listing.*, COALESCE(seller.display_name, 'TradeIt member') AS seller_display_name,
             EXISTS (SELECT 1 FROM listing_reservations WHERE listing_id = listing.id) AS is_reserved,
             ${listingImages}
      FROM listings AS listing
      LEFT JOIN listing_images AS image ON image.listing_id = listing.id
      LEFT JOIN profiles seller ON seller.user_id = listing.owner_id
      WHERE listing.id = $1 AND listing.status = 'ACTIVE'
      GROUP BY listing.id, seller.user_id
      `,[id])

    return result.rows[0] ??  null
}
// this is service to update the listings and we are using patch 
export async function updateListing(
  id: string,
  ownerId: string,
  data: UpdateListingInput
) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // 1. Find the listing and lock it during the update
    const existingResult = await client.query(
      `SELECT *
       FROM listings
       WHERE id = $1
         AND owner_id = $2
         AND status = 'ACTIVE'
       FOR UPDATE`,
      [id, ownerId]
    );

    const existingListing = existingResult.rows[0];

    if (!existingListing) {
      await client.query("ROLLBACK");
      return null;
    }

    // 2. Combine existing values with incoming changes
    const finalListing = {
      ...existingListing,
      ...data
    };

    // 3. Validate the final price and listing type
    if (
      (finalListing.listing_type === "SELL" ||
        finalListing.listing_type === "BOTH") &&
      finalListing.price == null
    ) {
      throw new InvalidListingUpdateError(
        "SELL and BOTH listings require a price"
      );
    }

    // 4. Extract updated fields
    const { title, description, price, listing_type } = data;

    const hasDescription = Object.hasOwn(data, "description");
    const hasPrice = Object.hasOwn(data, "price");

    // 5. Update only the supplied fields
    const result = await client.query(
      `UPDATE listings
       SET
         title = COALESCE($3, title),

         description = CASE
           WHEN $4::boolean THEN $5
           ELSE description
         END,

         price = CASE
           WHEN $6::boolean THEN $7
           ELSE price
         END,

         listing_type = COALESCE($8, listing_type),
         updated_at = NOW()

       WHERE id = $1
         AND owner_id = $2
         AND status = 'ACTIVE'

       RETURNING *`,
      [
        id,
        ownerId,
        title ?? null,
        hasDescription,
        description ?? null,
        hasPrice,
        price ?? null,
        listing_type ?? null
      ]
    );

    await client.query("COMMIT");

    return result.rows[0] ?? null;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

//service to delete the listing 
export async function deleteListing(
  id: string,
  ownerId: string
) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");
    const listing = await client.query(
      `SELECT 1 FROM listings WHERE id = $1 AND owner_id = $2 AND status = 'ACTIVE' FOR UPDATE`,
      [id, ownerId]
    );
    if (!listing.rowCount) {
      await client.query("COMMIT");
      return null;
    }

    const reservation = await client.query(
      `SELECT 1 FROM listing_reservations lr
       WHERE lr.listing_id = $1`,
      [id]
    );
    if (reservation.rowCount) {
      throw new ReservedListingError("This listing is reserved for an exchange.");
    }

    const { rows: [removed] } = await client.query(
      `UPDATE listings SET status = 'REMOVED', updated_at = NOW() WHERE id = $1 RETURNING *`,
      [id]
    );
    await client.query("COMMIT");
    return removed;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
