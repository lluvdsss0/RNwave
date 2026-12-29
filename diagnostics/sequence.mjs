import assert from 'node:assert/strict'

// Run in an isolated browser context with the factory phrase loaded. Use the same
// visible controls as a performer, including the transport clock for count-in.
export async function testSequence(page) {
  const errors = []
  const report = error => errors.push(error.message)
  page.on('pageerror', report)

  const editor = page.locator('.seq')
  const track = index => editor.locator('.seq-toolbar .seq-group').first().locator('button').nth(index - 1)
  const bar = index => editor.locator('[aria-label="Такт"] button').nth(index - 1)
  const cell = (step, midi) => editor.locator(`[data-step="${step}"][data-midi="${midi}"]`)
  const open = async () => {
    await page.locator('.bars button').nth(1).click()
    await editor.waitFor()
    if (await editor.locator('.seq-tip').isVisible()) await editor.locator('.seq-tip button').click()
    await track(1).click()
    assert.equal(await bar(2).getAttribute('aria-pressed'), 'true')
  }
  const clockIn = (measure, first, last) => page.waitForFunction(([m, a, b]) => {
    const clock = document.querySelector('.seq-clock')?.textContent?.split('·').map(Number)
    return clock?.[0] === m && clock[1] >= a && clock[1] <= b
  }, [measure, first, last], {timeout: 12000})

  try {
    await open()
    const note = cell(18, 70)
    assert.equal(await note.getAttribute('aria-pressed'), 'false')
    await note.click()
    const grip = note.locator('.seq-grip')
    await grip.scrollIntoViewIfNeeded()
    const handle = await grip.boundingBox()
    const { width } = await note.boundingBox()
    const x = handle.x + handle.width / 2
    const y = handle.y + handle.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 3 * width, y, {steps: 8})
    await page.mouse.up()
    const length = editor.locator('.seq-note input').last()
    assert.equal(await length.inputValue(), '4')
    await editor.getByRole('button', {name: 'undo', exact: true}).click()
    assert.equal(await length.inputValue(), '1', 'A drag must be one undo action')
    await editor.getByRole('button', {name: 'redo', exact: true}).click()
    assert.equal(await length.inputValue(), '4')
    const velocity = editor.locator('.seq-note input').first()
    await velocity.press('ArrowLeft')
    assert.equal(await velocity.inputValue(), '79')

    await track(2).click()
    await bar(4).click()
    await editor.locator('.seq-rec').click()
    await page.waitForFunction(() => document.querySelector('.seq-clock')?.textContent.includes('−'))
    await clockIn(4, 9, 13)
    await page.keyboard.down('w')
    await page.keyboard.down('e')
    await clockIn(1, 3, 10)
    // Changing voice while holding a chord must still release the SMS notes.
    await track(4).click()
    await page.keyboard.up('w')
    await page.keyboard.up('e')
    await editor.locator('.seq-rec').click()
    await editor.locator('.seq-rec[aria-pressed="false"]').waitFor()
    await track(2).click()
    assert.equal(await bar(4).getAttribute('aria-pressed'), 'true', 'Playback moved the editor')
    for (const midi of [61, 63]) {
      assert.equal(await editor.locator(`.seq-cell[data-midi="${midi}"].is-start`).count(), 1)
    }
    await bar(1).click()
    for (const midi of [61, 63]) {
      assert.match(await cell(0, midi).getAttribute('class'), /is-held/, 'Missing tail after loop boundary')
    }

    await track(1).click()
    await bar(2).click()
    await cell(19, 66).click()
    assert.equal(await cell(19, 66).getAttribute('aria-pressed'), 'true')
    await page.keyboard.press('Escape')
    await editor.waitFor({state: 'hidden'})
    await open()
    assert.equal(await editor.locator('.seq-player [aria-label="Play"]').getAttribute('aria-pressed'), 'true')
    await editor.locator('.seq-player [aria-label="Stop"]').click()
    await page.keyboard.press('Escape')
    await editor.waitFor({state: 'hidden'})

    await page.reload()
    await open()
    assert.equal(await note.getAttribute('aria-pressed'), 'true')
    assert.match(await cell(21, 70).getAttribute('class'), /is-held/)
    assert.equal(await cell(19, 66).getAttribute('aria-pressed'), 'true')
    await track(2).click()
    await bar(1).click()
    assert.match(await cell(0, 61).getAttribute('class'), /is-held/)
    await page.keyboard.press('Escape')
    await editor.waitFor({state: 'hidden'})
    assert.deepEqual(errors, [])
    console.log('Sequence: edit, resize, velocity, undo/redo, loop recording, live edit and reload passed.')
  } finally {
    page.off('pageerror', report)
  }
}

// A second scenario starts without the demo and verifies that the arrangement
// leaves the user's phrase intact, including a change made during auto playback.
export async function testFromEmpty(page) {
  const editor = page.locator('.seq')
  const track = index => editor.locator('.seq-toolbar .seq-group').first().locator('button').nth(index - 1).click()
  const cell = (step, midi) => editor.locator(`[data-step="${step}"][data-midi="${midi}"]`)
  const openBar2 = async () => {
    await page.locator('.bars button').nth(1).click()
    await editor.waitFor()
    if (await editor.locator('.seq-tip').isVisible()) await editor.locator('.seq-tip button').click()
  }
  const close = async () => {
    await page.keyboard.press('Escape')
    await editor.waitFor({state: 'hidden'})
  }
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('rnwave.studio.v3')))
  const waitSaved = (amount, mode) => page.waitForFunction(([count, state]) => {
    const p = JSON.parse(localStorage.getItem('rnwave.studio.v3'))
    return p?.notes.length === count && p.mode === state
  }, [amount, mode])
  const mode = label => page.locator('.modes').getByText(label, {exact:true}).click()

  // Intentionally empty scores must stay empty after the one-time migration.
  await page.evaluate(() => {
    const key = 'rnwave.studio.v3'
    const project = JSON.parse(localStorage.getItem(key))
    localStorage.setItem(key, JSON.stringify({...project, notes: []}))
  })
  await page.reload()
  await waitSaved(0, 'auto')
  await page.locator('.track-name').getByText('edit → sequence').waitFor()
  await page.getByRole('button',{name:'file',exact:true}).click()
  await page.locator('.dropdown button').click()
  await page.getByRole('alert').waitFor()
  await page.getByRole('alert').locator('button').click()
  await waitSaved(0,'auto')
  await openBar2()
  await track(1)
  for (const [step, midi] of [[16,60], [19,64], [21,67]]) await cell(step, midi).click()
  await track(2)
  await editor.locator('.seq-rec').click()
  await page.waitForFunction(() => /^2 · (0[7-9]|1[01])$/.test(document.querySelector('.seq-clock')?.textContent))
  await page.keyboard.press('j', {delay: 180})
  await waitSaved(4, 'auto')
  const recorded = (await saved()).notes.find(n => n.voice === 2)
  assert.ok(recorded?.midi === 71 && recorded.step >= 16 && recorded.step < 32)
  await editor.locator('.seq-player [aria-label="Stop"]').click()
  await track(3)
  await cell(16, 36).click()
  await track(4)
  assert.equal(await editor.locator('.seq-key').count(), 4)
  await cell(16, 36).click()
  await cell(24, 38).click()
  await close()
  await mode('manual')
  await waitSaved(7, 'manual')
  const phrase = (await saved()).notes
  assert.deepEqual(phrase.map(n => n.voice), [1,1,1,2,3,4,4])
  await page.locator('.play').click()
  await page.waitForFunction(() => document.querySelectorAll('.bars button')[0].ariaPressed === 'true')
  await page.waitForFunction(() => document.querySelectorAll('.bars button')[1].ariaPressed === 'true'
    && parseFloat(document.querySelector('.meter.level').style.getPropertyValue('--off')) < 100)
  await mode('auto')
  await waitSaved(7, 'auto')
  await page.waitForFunction(() => document.querySelectorAll('.bars button')[2].ariaPressed === 'true')
  await openBar2()
  await track(1)
  await cell(28, 72).click()
  await close()
  await waitSaved(8, 'auto')
  await mode('manual')
  await waitSaved(8, 'manual')
  // Let the pending mode switch reach its beat before stopping.
  await page.waitForFunction(() => document.querySelectorAll('.bars button')[3].ariaPressed === 'true')
  await page.locator('.stop').click()
  const edited = await saved()
  assert.deepEqual(edited.notes.slice(0, 7), phrase)
  assert.ok(edited.notes.some(n => n.voice === 1 && n.step === 28 && n.midi === 72))
  await page.reload()
  await page.locator('.deck').waitFor()
  assert.deepEqual(await saved(), edited)
  await openBar2()
  assert.equal(await cell(28, 72).getAttribute('aria-pressed'), 'true')
  await close()
  console.log('From empty: glass, recorded SMS, bass and rhythm, manual → auto → edit → manual, reload passed.')
}
