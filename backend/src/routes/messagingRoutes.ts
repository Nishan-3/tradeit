import { Router } from "express";
import { getInboxController, getMessagesController, sendMessageController, startConversationController } from "../controllers/messagingController.js";
import { limitByAccount } from "../middleware/rateLimit.js";
import { requireAuth } from "../middleware/requireAuth.js";

const router = Router();
router.use(requireAuth);
router.post("/", limitByAccount("conversation-start", 20, 3600), startConversationController);
router.get("/", getInboxController);
router.get("/:id/messages", getMessagesController);
router.post("/:id/messages", limitByAccount("message-send", 30, 60), sendMessageController);

export default router;
