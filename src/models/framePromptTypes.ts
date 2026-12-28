export const frameIntents = ['describe', 'before', 'after', 'bridge'] as const;
export type FrameIntent = (typeof frameIntents)[number];
export type FrameEngine = 'kie-deepseek' | 'kie-gemini' | 'local';
export interface FramePromptRequest {
  image: string;
  intent: FrameIntent;
  direction?: string;
  context?: string;
  engine?: FrameEngine;
}
export const maxFrameContext = 6000;
export const maxFrameDirection = 2000;
export type PanelPrompt = {
  text: string;
  intent: FrameIntent;
  clipId?: string;
  image?: string;
};
