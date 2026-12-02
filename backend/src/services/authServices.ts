import argon2 from 'argon2'
import {pool} from '../config/db.js'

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

export async function loginUser(input:loginInput){
    const result = await pool.query(
        `SELECT id,email,password_hash
        FROM users
        WHERE email=$1`,
        [input.email]
    );
    const user=result.rows[0]

    if(!user){
        return null
    }

    const isValid = argon2.verify(user.password_hash,user.email)

    if (!isValid) {
        return null;
      }
    
      return {
        id: user.id,
        email: user.email
      };
    
}