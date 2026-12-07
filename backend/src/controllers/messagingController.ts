import type { Request, RequestHandler } from "express";
import type { ZodType } from "zod";
import { conversationIdSchema, inboxSchema, messagePageSchema, sendMessageSchema, startConversationSchema } from "../schemas/messagingSchema.js";
import { getInbox, getMessages, MessagingError, sendMessage, startConversation } from "../services/messagingService.js";

function parse<T>(schema: ZodType<T>, data: unknown, message: string): T {
  const result = schema.safeParse(data);
  if (!result.success) throw new MessagingError(400, message);
  return result.data;
}

function handleMessaging(action: (req: Request, userId: string) => Promise<{ status?: number; data: object }>): RequestHandler {
  return async (req, res) => {
    if (!req.authUserId) {
      res.status(401).json({ success: false, message: "Authentication required." });
      return;
    }
    try {
      const { status = 200, data } = await action(req, req.authUserId);
      res.status(status).json({ success: true, ...data });
    } catch (error) {
      if (error instanceof MessagingError) {
        res.status(error.status).json({ success: false, message: error.message });
        return;
      }
      console.error("Messaging request failed");
      res.status(500).json({ success: false, message: "Unable to process the messaging request." });
    }
  };
}

export const startConversationController = handleMessaging(async (req, userId) => {
  const { listingId } = parse(startConversationSchema, req.body, "Provide a valid listing ID.");
  const { id, created } = await startConversation(userId, listingId);
  return { status: created ? 201 : 200, data: { conversation: { id } } };
});

export const getInboxController = handleMessaging(async (req, userId) => {
  const { page, limit } = parse(inboxSchema, req.query, "Invalid inbox page.");
  return { data: await getInbox(userId, page, limit) };
});

export const getMessagesController = handleMessaging(async (req, userId) => {
  const id = parse(conversationIdSchema, req.params.id, "Invalid conversation ID.");
  const page = parse(messagePageSchema, req.query, "Invalid message pagination.");
  return { data: await getMessages(userId, id, page) };
});

export const sendMessageController = handleMessaging(async (req, userId) => {
  const id = parse(conversationIdSchema, req.params.id, "Invalid conversation ID.");
  const { body } = parse(sendMessageSchema, req.body, "Enter a message between 1 and 2,000 characters.");
  return { status: 201, data: { message: await sendMessage(userId, id, body) } };
});
