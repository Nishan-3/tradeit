import type { CookieOptions, Request, Response } from "express";
import { registerSchema ,loginSchema} from "../schemas/authSchema.js";
import { registerUser,loginUser } from "../services/authServices.js";
import { createSession, revokeSession, sessionTokenFromCookie} from "../services/sessionService.js";
import { DatabaseError } from "pg";
import { betaInviteValid } from "../config/release.js";


function sessionCookieOptions(): CookieOptions {
  return { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/" };
}

export async function registerController(req:Request,res:Response){
    const parsed = registerSchema.safeParse(req.body)
    if(!parsed.success){
        return res.status(400).json({
            success:false,
            error:parsed.error.flatten()
        })
    }
    if (!betaInviteValid(parsed.data.betaInvite)) {
      return res.status(403).json({ success: false, message: "A valid private-beta invitation is required." });
    }
    try{
        const user = await registerUser(parsed.data)
        return res.status(201).json({
            success:true,
            user}
        )
    }
    catch (error) {
        if (
          error instanceof Error &&
          (error as DatabaseError).code === "23505"
        ) {
          return res.status(409).json({
            success: false,
            message: "Unable to register with those details."
          });
        }
      
        console.error("Registration failed");
      
        return res.status(500).json({
          success: false,
          message: "Unable to register user"
        });
    
    }
}


export async function loginController(
  req: Request,
  res: Response
) {
  const parsed = loginSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid request data"
    });
  }

  try {
    const user = await loginUser(parsed.data);

    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password"
      });
    }
    const { token, expiresAt } = await createSession(user.id);

    res.cookie("tradeit_session", token, { ...sessionCookieOptions(), expires: expiresAt });
    return res.status(200).json({
      success: true,
      message: "Credentials verified",
      user
    });

  } catch (error) {
    console.error("Login failed");

    return res.status(500).json({
      success: false,
      message: "Unable to process login"
    });
  }
}


export const logOutController = async(req:Request,res:Response)=>{
  try{
    const token = sessionTokenFromCookie(req.headers.cookie);
    if (token) await revokeSession(token);
    res.clearCookie("tradeit_session", sessionCookieOptions());

        return res.status(200).json({
      success: true,
      message: "Logged out successfully"
    });

  }catch(err){
     console.error("Logout failed");

    return res.status(500).json({
      success: false,
      message: "Unable to log out"
    });
  }

}