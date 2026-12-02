import type { RequestHandler } from "express";
import { verifySession } from "../services/sessionService.js";
import { success } from "zod";

export const  requireAuth:RequestHandler = async (req,res,next) =>{
    try{
    // read the cookie header 

    const cookieHeader = req.headers.cookie;
    const token = cookieHeader?.split(";").
                    map((cookie)=> cookie.trim()).
                    find((cookie) => cookie.startsWith('tradeit_session='))?.
                    slice("tradeit_session=".length)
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
            message:"Invalid or expired Session"
        });
        return;

    }
    req.authUserId = session.user_id
    next();  

}catch(error){
    next(error);
}
}
