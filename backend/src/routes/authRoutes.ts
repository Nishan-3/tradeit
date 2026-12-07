import { Router } from "express";
import { limitByIp, limitLoginEmail } from "../middleware/rateLimit.js";
import { registerController,loginController,logOutController} from "../controllers/authController.js";


const router = Router();

router.post("/register", limitByIp("register", 10, 3600), registerController)
router.post("/login", limitByIp("login-ip", 30, 900), limitLoginEmail, loginController)
router.post('/logout',logOutController)

export default router