import type { Request, Response } from "express";
import { registerSchema ,loginSchema} from "../schemas/authSchema.js";
import { registerUser,loginUser } from "../services/authServices.js";
import { createSession ,revokeSession} from "../services/sessionService.js";
import { DatabaseError } from "pg";


export async function registerController(req:Request,res:Response){
    const parsed = registerSchema.safeParse(req.body)
    if(!parsed.success){
        return res.status(400).json({
            success:false,
            error:parsed.error.flatten()
        })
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
            message: "An account with this email already exists"
          });
        }
      
        console.error("Registration failed:", error);
      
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

    res.cookie("tradeit_session", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      expires: expiresAt,
      path: "/"
    });
    return res.status(200).json({
      success: true,
      message: "Credentials verified",
      user
    });

  } catch (error) {
    console.error("Login failed:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to process login"
    });
  }
}


export const logOutController = async(req:Request,res:Response)=>{
  try{
    const cookieHeader = req.headers.cookie;

    const token = cookieHeader?.split(';').map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith("tradeit_session="))?.slice("tradeit_session=".length)

    if(token){
      await revokeSession(token);
    }

    res.clearCookie("tradeit_session" ,{
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/"
    })

        return res.status(200).json({
      success: true,
      message: "Logged out successfully"
    });

  }catch(err){
     console.error("Logout failed:", err);

    return res.status(500).json({
      success: false,
      message: "Unable to log out"
    });
  }

}