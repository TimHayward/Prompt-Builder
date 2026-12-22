/**
 * API Route for a single Saved Prompts folder (Update, Delete)
 */
import { NextResponse } from 'next/server';
import { updatePromptFolderRequestSchema } from '@/types/contracts';
import {
  deletePromptFolder,
  promptFolderExists,
  updatePromptFolder,
  wouldCreateCycle,
} from '@/lib/repositories/promptFoldersRepository';
import { errorResponse, parseRequestBody } from '@/lib/apiValidation';

interface RouteParams {
  // Next.js 15 hands route params to the handler as a promise.
  params: Promise<{ id: string }>;
}

/**
 * PUT /api/prompt-folders/[id]
 * Renames, moves or folds a folder.
 */
export async function PUT(request: Request, { params }: RouteParams) {
  const { id } = await params;

  try {
    const parsed = await parseRequestBody(request, updatePromptFolderRequestSchema);
    if (!parsed.ok) return parsed.response;

    if (!promptFolderExists(id)) return errorResponse('Folder not found', 404);

    const { parentId } = parsed.data;
    if (parentId !== undefined && parentId !== null) {
      if (!promptFolderExists(parentId)) return errorResponse('Parent folder not found', 400);
      if (wouldCreateCycle(id, parentId)) {
        return errorResponse('A folder cannot be moved inside itself', 400);
      }
    }

    const updated = updatePromptFolder(id, parsed.data);
    return updated ? NextResponse.json(updated) : errorResponse('Folder not found', 404);
  } catch (error) {
    console.error(`Error updating prompt folder ${id}:`, error);
    return errorResponse('Failed to update prompt folder', 500);
  }
}

/**
 * DELETE /api/prompt-folders/[id]
 * Deletes the folder and its subfolders. Prompts inside are kept and move to
 * the deleted folder's parent; the response says where.
 */
export async function DELETE(request: Request, { params }: RouteParams) {
  const { id } = await params;

  try {
    const result = deletePromptFolder(id);
    return result ? NextResponse.json(result) : errorResponse('Folder not found', 404);
  } catch (error) {
    console.error(`Error deleting prompt folder ${id}:`, error);
    return errorResponse('Failed to delete prompt folder', 500);
  }
}
