/**
 * Compatibility helper for UI controls that render either a native <select> or
 * an accessible portal combobox (<button role="combobox"> + [role="listbox"]).
 */
export async function selectOptionCompat(page, locator, value) {
  const tag = await locator.evaluate((el) => el.tagName.toLowerCase())
  if (tag === 'select') {
    await locator.selectOption(String(value))
    return
  }
  await locator.click()
  const listbox = page.locator('[role="listbox"]').last()
  await listbox.waitFor({ state: 'visible', timeout: 5_000 })
  const options = listbox.locator('[role="option"]')
  const count = await options.count()
  let targetIdx = -1
  for (let i = 0; i < count; i += 1) {
    if ((await options.nth(i).getAttribute('data-option-value')) === String(value)) {
      targetIdx = i
      break
    }
  }
  if (targetIdx < 0) {
    throw new Error(`selectOptionCompat: option ${JSON.stringify(value)} not found among ${count} options`)
  }
  await options.nth(targetIdx).click()
  await listbox.waitFor({ state: 'hidden', timeout: 5_000 }).catch(() => {})
}

export async function readSelectValueCompat(locator) {
  const tag = await locator.evaluate((el) => el.tagName.toLowerCase())
  if (tag === 'select') {
    return locator.inputValue()
  }
  return (await locator.getAttribute('data-value')) ?? ''
}
