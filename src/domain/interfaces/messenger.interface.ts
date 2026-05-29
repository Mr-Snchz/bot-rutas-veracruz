export interface IMessenger {
  sendMessage(chatId: string, text: string): Promise<void>;
  sendLocation(chatId: string, lat: number, lng: number): Promise<void>;
  sendPhoto?(chatId: string, photoUrl: string, caption?: string): Promise<void>;
}