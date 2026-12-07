import argon2 from 'argon2'
import {pool} from '../config/db.js'

// Verify against a non-account hash on misses to keep the Argon2 work comparable.
const dummyPasswordHash = "$argon2id$v=19$m=65536,t=3,p=4$z+kNP68+F1mZF/x+4eHkxA$Yfg4fCPqzloe7ufax+KlceYZWcjHPkXIezKakqRiTis";

type registerInput = {
    email:string,
    name:string,
    password:string
}

type loginInput = {
    email:string,
    password:string
}


export async function registerUser(input:registerInput){
    const passwordHash = await argon2.hash(input.password,{
        type:argon2.argon2id
    })
    const client = await pool.connect()
    try{
        await client.query('BEGIN')
        //create the user 
        const userResult = await client.query(
           `INSERT INTO users(email,password_hash)
           VALUES($1,$2)
           RETURNING id,email,created_at`,
           [input.email,passwordHash]
        )

        const user = userResult.rows[0];

        await client.query(
            `INSERT INTO profiles(user_id,display_name)
            VALUES($1,$2)`,
            [user.id,input.name]
        )
        await client.query("COMMIT");

        return user;
    }catch(error){
        await client.query("ROLLBACK");
    throw error;
    }finally{
        client.release()
    }

}

export async function loginUser(input: loginInput) {
  const result = await pool.query(
    `SELECT id, email, password_hash
     FROM users
     WHERE email = $1`,
    [input.email]
  );

  const user = result.rows[0];

  const isValid = await argon2.verify(user?.password_hash ?? dummyPasswordHash, input.password);
  if (!user || !isValid) return null;

  return {
    id: user.id,
    email: user.email
  };
}