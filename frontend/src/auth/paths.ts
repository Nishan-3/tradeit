export const offersReceivedPath = "/offers-received";
export const myTradesPath = "/my-trades";
export const myExchangesPath = "/my-exchanges";

export const myProfilePath = "/my-profile";
export const editProfilePath = "/my-profile/edit";
export const accountSettingsPath = "/account-settings";
export const publicProfileRoute = "/profiles/:userId";

export function publicProfilePath(userId: string) {
  return `/profiles/${encodeURIComponent(userId)}`;
}

export const messagesPath = "/messages";
export const messagesRoute = "/messages/:conversationId?";

export function messageThreadPath(conversationId: string) {
  return `${messagesPath}/${encodeURIComponent(conversationId)}`;
}
