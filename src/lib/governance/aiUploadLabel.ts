/**
 * How an uploaded file is described in the chat and to the external model.
 *
 * File names often carry the patient's name or record number
 * ("Lab_Budi_Santoso_RM1234.pdf"). The chat history is sent to the model on
 * every later turn, so the upload line names the kind of file, never its name.
 */
export function uploadKindLabel(mimeType: string): string {
  const type = (mimeType || '').toLowerCase()
  if (type === 'application/pdf') return 'a PDF'
  if (type.startsWith('image/')) return 'an image'
  if (type.includes('sheet') || type.includes('excel') || type === 'text/csv') return 'a spreadsheet'
  if (type.includes('word') || type.includes('document')) return 'a document'
  if (type.startsWith('text/')) return 'a text file'
  return 'a file'
}

export function uploadChatLine(kind: 'file' | 'image', mimeType: string): string {
  return kind === 'image' ? '🖼️ Uploaded an image' : `📎 Uploaded ${uploadKindLabel(mimeType)}`
}

export function uploadVisionPrompt(mimeType: string): string {
  return `Read and analyze the contents of this uploaded ${uploadKindLabel(mimeType).replace(/^an? /, '')}.`
}
