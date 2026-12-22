/**
 * API Route for Saved Prompts folders (List and Create)
 */
import { NextResponse } from 'next/server';
import { createPromptFolderRequestSchema } from '@/types/contracts';
import {
  createPromptFolder,
  listPromptFolders,
  promptFolderExists,
} from '@/lib/repositories/promptFoldersRepository';
import { errorResponse, parseRequestBody } from '@/lib/apiValidation';

/**
 * GET /api/prompt-folders
 * Every folder, flat, in sibling order. The client builds the tree.
 */
export async function GET() {
  try {
    return NextResponse.json(listPromptFolders());
  } catch (error) {
    console.error('Error fetching prompt folders:', error);
    return errorResponse('Failed to fetch prompt folders', 500);
  }
}

/**
 * POST /api/prompt-folders
 * Creates a folder, at the top level or inside `parentId`.
 */
export async function POST(request: Request) {
  try {
    const parsed = await parseRequestBody(request, createPromptFolderRequestSchema);
    if (!parsed.ok) return parsed.response;

    const parentId = parsed.data.parentId ?? null;
    if (parentId !== null && !promptFolderExists(parentId)) {
      return errorResponse('Parent folder not found', 400);
    }

    return NextResponse.json(createPromptFolder(parsed.data.name, parentId), { status: 201 });
  } catch (error) {
    console.error('Error creating prompt folder:', error);
    return errorResponse('Failed to create prompt folder', 500);
  }
}
