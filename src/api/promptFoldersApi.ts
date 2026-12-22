/**
 * Prompt folders API client
 *
 * The browser's half of the Saved Prompts folder endpoints. Filing a prompt in
 * a folder is not here: it is a field on the prompt, saved with the prompt.
 */

import { apiRequest, apiSend } from '@/lib/apiClient';
import type { CreatePromptFolderRequest, UpdatePromptFolderRequest } from '@/types/contracts';
import type { PromptFolder } from '@/types';

/** Every folder, flat, in sibling order. */
export const fetchPromptFolders = async (): Promise<PromptFolder[]> => {
  const folders = await apiRequest<PromptFolder[]>('/api/prompt-folders');
  // Defensive: anything but a list means no folders, not a broken sidebar.
  return Array.isArray(folders) ? folders : [];
};

export const createPromptFolder = (request: CreatePromptFolderRequest): Promise<PromptFolder> =>
  apiSend<PromptFolder>('/api/prompt-folders', 'POST', request);

export const updatePromptFolder = (
  id: string,
  changes: UpdatePromptFolderRequest
): Promise<PromptFolder> => apiSend<PromptFolder>(`/api/prompt-folders/${id}`, 'PUT', changes);

/** Deletes a folder and its subfolders; the prompts inside move to its parent. */
export const deletePromptFolder = (
  id: string
): Promise<{ removedFolderIds: string[]; promptsMovedTo: string | null }> =>
  apiSend(`/api/prompt-folders/${id}`, 'DELETE');
