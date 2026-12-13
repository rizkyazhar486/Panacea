// An uploaded file's name often carries the patient's name or record number.
// The chat history goes to the external model on every later turn, so the
// upload line and the vision prompt name the kind of file, never the file.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { uploadChatLine, uploadKindLabel, uploadVisionPrompt } from '../../src/lib/governance/aiUploadLabel.ts'

test('the kind of file is read from its MIME type', () => {
  assert.equal(uploadKindLabel('application/pdf'), 'a PDF')
  assert.equal(uploadKindLabel('image/jpeg'), 'an image')
  assert.equal(uploadKindLabel('text/csv'), 'a spreadsheet')
  assert.equal(uploadKindLabel('application/vnd.openxmlformats-officedocument.wordprocessingml.document'), 'a document')
  assert.equal(uploadKindLabel('text/plain'), 'a text file')
  assert.equal(uploadKindLabel(''), 'a file')
})

test('upload lines and the vision prompt carry no file name', () => {
  assert.equal(uploadChatLine('file', 'application/pdf'), '📎 Uploaded a PDF')
  assert.equal(uploadChatLine('image', 'image/png'), '🖼️ Uploaded an image')
  assert.equal(uploadVisionPrompt('application/pdf'), 'Read and analyze the contents of this uploaded PDF.')
  assert.equal(uploadVisionPrompt(''), 'Read and analyze the contents of this uploaded file.')
})

test('the chat uses the labels and never puts the file name in a message or prompt', () => {
  const chatbot = readFileSync(new URL('../../src/pages/clinical/Chatbot.tsx', import.meta.url), 'utf8')
  assert.match(chatbot, /content: uploadChatLine\('image', file\.type\)/)
  assert.match(chatbot, /content: uploadChatLine\('file', file\.type\)/)
  assert.match(chatbot, /api\.aiVision\(dataUrl, uploadVisionPrompt\(file\.type\)\)/)
  assert.doesNotMatch(chatbot, /\$\{file\.name\}/, 'a file name is templated into chat text again')
})

test('the template check catches a file name', () => {
  assert.match('`📎 Uploading file: ${file.name}`', /\$\{file\.name\}/)
})
