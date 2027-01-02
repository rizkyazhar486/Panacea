# E4: health data never reaches an outside AI (2027-01-02)

**Found.** On main `377b4192a`, the public profile with cloud keys sent free clinical text to OpenRouter or Anthropic.
The server only looked for identifiers and key phrases. `server/uji/klinisHanyaLokalHttp.uji.ts` failed on that
revision: a synthetic complaint was answered with status 200 by the (stubbed) outside provider. Whether real patient
text was sent in production is **not known** from the repository; provider logs are with the owner.

**Now.**

| Path | Rule |
|---|---|
| Speech, every role | Starts only after the browser confirms on-device recognition. Otherwise the person types. |
| Consultation recording | Stays in the open screen. No summary, no request, no storage. Deleted when consent is withdrawn or the account, patient or note changes. |
| Chat, draft note, image, deep consultation, education, second opinion, CodeMax, translation, credential review | `callClinicalModel`: the loopback model or an error. No fallback to a provider, in any profile. |
| Owner operations prompts | May use a provider. The text is built by the server from totals. |
| PubMed, trials, drug, gene, ICD and anatomy look-ups | One line, at most 200 characters, no identifiers. Anything else is refused before the request leaves. |
| Answers read aloud | Only by a voice on the device. |
| Signed record | An AI draft is refused, before and after waiting for the model. In an open note it never replaces what a person wrote. |
| Food and body photo that cannot be read | No result. Nothing invented, nothing saved. |

**Effect.** Without a local model these AI features are off on the public site and say so. Manual work is unchanged.

**Limits.** "On this device" is the browser's own statement; this repository cannot inspect the browser. No local model
has been independently verified, so automatic consultation summaries stay removed. Public posts and shared cards still
upload the image the person chose to Cloudinary. Network-level egress control at a hospital is still its own task.

**Rollback.** Revert the merge commit. That reopens the leak, so first remove `ANTHROPIC_API_KEY` and
`OPENROUTER_API_KEY` from the server.
