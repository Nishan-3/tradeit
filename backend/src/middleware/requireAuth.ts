import type { RequestHandler } from "express";
import { sessionTokenFromCookie, verifySession } from "../services/sessionService.js";

export const  requireAuth:RequestHandler = async (req,res,next) =>{
    try{
    const token = sessionTokenFromCookie(req.headers.cookie);
    if(!token){
        res.status(401).json({
            success:false,
            message:"Authentication required"

        });
        return;

    }

    //verify the token in postgres 

    const session = await verifySession(token)

    if(!session){
        res.status(401).json({
            success:false,
            message:"Authentication required"
        });
        return;

    }
    req.authUserId = session.user_id
    next();  

}catch(error){
    next(error);
}
}
