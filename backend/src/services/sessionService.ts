import { randomBytes, createHash } from "node:crypto";
import {pool} from '../config/db.js'

const SESSION_DURATION_DAYS = 7;

export function sessionTokenFromCookie(header?: string) {
  const token = header?.split(";").map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith("tradeit_session="))
    ?.slice("tradeit_session=".length);
  return token && /^[a-f0-9]{64}$/.test(token) ? token : undefined;
}


export async function createSession(userId:string){
      // Generate a cryptographically secure random token
  const token = randomBytes(32).toString("hex");

    // Hash the token before storing it
    const tokenHash = createHash("sha256")
    .update(token)
    .digest("hex");

      // Calculate when the session expires
  const expiresAt = new Date(
    Date.now() + SESSION_DURATION_DAYS * 24 * 60 * 60 * 1000
  );

  //save  the session to the postgres 

  await pool.query(`
    INSERT into auth_sessions(user_id,token_hash,expires_at)
    VALUES($1,$2,$3)`,
    [userId,tokenHash,expiresAt])

    return{
        token,expiresAt
    }
}


export const verifySession = async (token:string) =>{

  //first we will  hash the token 
  const hashedToken = createHash('sha256').update(token).digest('hex')

  const result = await pool.query(`
   SELECT user_id
   FROM auth_sessions
   WHERE token_hash =$1
   AND expires_at >Now()
   AND revoked_at IS NULL `,
  [hashedToken])

  return result.rows[0] ?? null
}


export const revokeSession = async (token: string) => {
  const hashToken = createHash("sha256")
    .update(token)
    .digest("hex");

  await pool.query(
    `UPDATE auth_sessions
     SET revoked_at = NOW()
     WHERE token_hash = $1
       AND revoked_at IS NULL`,
    [hashToken]
  );

};