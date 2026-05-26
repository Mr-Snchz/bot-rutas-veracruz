export interface IMessenger {
  /**
   * Envía un mensaje de texto plano a un chat específico
   * @param chatId Identificador único del usuario o grupo
   * @param text Contenido del mensaje (soporta Markdown/HTML según el adaptador)
   */
  sendMessage(chatId: string, text: string): Promise<void>;

  /**
   * Opcional: Envía un mensaje con una imagen adjunta (útil para tus Clientes Afiliados/Promociones)
   */
  sendPhoto?(chatId: string, photoUrl: string, caption?: string): Promise<void>;
}