# Presenter Guide (final deck v2)

**Deck:** `Asset_Security_Dashboard_CRC_Capstone_v2.pptx` · exactly 6 slides · **about 3 minutes 30 seconds**

**Preferred recording:** [Demo_Recording_73s.mp4](story-review/Demo_Recording_73s.mp4), 73 seconds, embedded on slide 5. The original 94-second recording remains an archive at `media/Demo_Recording.mp4`.

**Current delivery notes:** [Prepared Wednesday speaker notes](Prepared_Speaker_Notes.md), preserved verbatim from the prepared Keynote and embedded in the PowerPoint. Use the simplified three-part Slide 5 narration. Slides 1–3 and 6 include the owner’s expanded notes. Rehearse the expanded wording; 3:29 remains the earlier estimate.

**Earlier slide script and detailed cues:** [Natural_Script.md](story-review/Natural_Script.md) and the reference sections below retain the original visible wording and cue manifest. They do not replace the current delivery notes.

**Slide 6 links:** [Live demo](https://ammaarrehman.github.io/asset-security-dashboard/) and [GitHub source](https://github.com/ammaarrehman/asset-security-dashboard) are clickable labels and visible addresses. The existing QR still opens the demo.

**Playback:** The prepared Desktop Keynote retains its existing movie behavior. The regenerated PowerPoint requires a playback check in the chosen presentation app; do not assume autoplay. In the prepared Keynote, avoid pressing Space again while the movie is already playing.

## The project in one breath

During Discover 5 in Cyber Ready Clinic, I learned why organizations need to know what devices they have and how they are protected. I built a browser-only prototype that organizes device records and highlights gaps using simple rules. Every device is fictional. The app works from what people record and does not scan or verify real devices.

## Timing

| Slide | Starts | Length |
| --- | --- | --- |
| 1. Asset Security Dashboard | 0:00 | 20 s |
| 2. Why I decided to build this | 0:20 | 35 s |
| 3. What my dashboard does | 0:55 | 25 s |
| 4. Here’s an example | 1:20 | 20 s |
| 5. Let me show you | 1:40 | 79 s |
| 6. What I took away from this | 2:59 | 30 s |
| **End** | **3:29** | **About 3:30** |

This is a rehearsal plan, not a measured recording of your voice. Aim for a natural **3:20 to 4:00**, with a hard maximum under five minutes. The five non-demo slides contain about 170 words. Their allocations include time to point and pause. Slide 5 includes the fixed 73-second video plus six seconds to start playback and advance. Demo narration overlaps the video and must not be added again.

Speak comfortably and let the audience read the status changes. Do not add filler to fill an allocation. If you run long, reduce repeated explanation rather than speeding up the patch change. Questions are additional.

## Slide 1: Asset Security Dashboard (0:00 to 0:20)

**Say:**
> Hi, I’m Ammaar, and this is my Cyber Ready Clinic capstone. I built a dashboard that helps small organizations keep track of their devices and basic security information.

**Point at:** Look at the audience first, then briefly point to the dashboard screenshot. It shows 18 fictional devices.

**If asked:** Every device is fictional. This is a browser-only educational prototype. It has not been deployed for a real organization.

## Slide 2: Why I decided to build this (0:20 to 0:55)

**Say:**
> During Discover 5 in Cyber Ready Clinic, I learned how important it is to know what devices an organization has and how they’re protected. If that information is missing or out of date, it’s harder to tell what needs attention.

**Point at:** Point to the blanks, the question mark, and “Not sure.” Give the audience a moment to notice the missing answers. Discover 5 is the personal learning connection. Do not describe client records or imply deployment.

**If asked:** The list is a fictional example. Outreach Laptop 03 has overdue updates. Intake Laptop 01 has no protection installed and backups off. Two other devices have missing answers.

## Slide 3: What my dashboard does (0:55 to 1:20)

**Say:**
> My dashboard puts device information in one place. You can record the status of updates, security software, and backups. Based on those records, it highlights gaps and suggests what to check next.

**Point at:** Point across the existing diagram as you explain the flow. “Security software” explains the word “protection” in the diagram.

**If asked:** The rules are fixed. The same record evaluated on the same UTC date gives the same result. Unknown remains something to follow up rather than a guess about the device.

## Slide 4: Here’s an example (1:20 to 1:40)

**Say:**
> This laptop’s record shows overdue updates, so the dashboard flags it. Once someone confirms the updates are installed, they update the record and the recorded finding clears.

**Point at:** Point to Overdue, then Up to date, then one finding becoming zero. Keep this as a short preview of the demo.

**If asked:** A person installs updates and checks that they worked before updating the record. The dashboard does not touch the laptop.

## Slide 5: Let me show you (1:40 to 2:59)

**Say:**
> These are 18 fictional devices. I’ll follow one laptop’s record.

**Point at:** Click the video once to start it. In Keynote, press the space bar once. Say the two sentences once over the opening overview, then follow the cue table. The video has no audio.

**If asked:** The patch-option menu itself is not visible in the recording. Direct attention to the field as its value changes. Healthy means no gaps were flagged from the recorded values. It does not establish that a device is secure.

Times are relative to the start of the video. They are rounded cues, not exact frame boundaries.

| Video time (approximately) | On screen | Say |
| --- | --- | --- |
| 0:00 | Overview: 18 total assets, 13 findings | (the slide text above) |
| 0:09 | Inventory opens | I'll open the inventory and search for Outreach Laptop 03. |
| 0:13 | Searching for Outreach | (pause while the search completes) |
| 0:18 | Laptop details: Patch status Overdue, finding Patches overdue | Its record says updates are overdue. That creates a finding. |
| 0:25 | The recommended action remains visible | The next step is to install the updates and check that they worked. |
| 0:34 | Edit asset, magnified on Patch status | Then I change Patch status to Up to date and save the record. |
| 0:38 | Patch status changes to Up to date | (continue the previous line) |
| 0:42 | Save completes and the laptop shows Healthy | The laptop now shows Healthy. |
| 0:48 | Security findings badge shows 12 | The total findings have dropped from thirteen to twelve. |
| 0:54 | The reopened record shows Healthy and 0 findings | The record now has zero findings. That means no gaps are recorded. |
| 1:01 | The record closes and navigation returns to Overview | (pause while the overview opens) |
| 1:04 | Overview: 18 total, 10 healthy, 5 need attention, 3 unknown | The overview updates too. The other devices still need follow-up. |
| 1:13 | Video ends | Move to slide 6. |

The value changes at 0:37.800. Save completes at 0:41.867. Keep the real-world prerequisite sentence before the edit. Pause for Healthy and the zero-findings confirmation. Narration during playback is already included in the 73 seconds.

## Slide 6: What I took away from this (2:59 to 3:29)

**Say:**
> CRC taught me why it matters to know what devices you have. Building this also taught me to keep missing information visible. The dashboard organizes what people record. It doesn’t scan devices or verify their security.

**Point at:** Look at the audience for the closing sentence. Then say “Thank you.” The QR code stays available without adding another feature tour.

**If asked:** The prototype does not scan devices, apply patches, verify controls, or prove compliance. The QR code opens the published redesigned [learning demo](https://ammaarrehman.github.io/asset-security-dashboard/).

## Glossary

| Word | Simple meaning |
| --- | --- |
| **Asset** | Something an organization owns and must protect. Here, a device. |
| **Inventory** | The full list of devices and who uses them. |
| **Security control** | A protection that should be in place: security software, updates, or backups. |
| **Endpoint protection** | Security software on a device, like antivirus. |
| **Patch** | A security update that fixes a known weakness. |
| **Backup** | A saved copy of data so you can restore it. |
| **Finding** | A problem the dashboard spotted in the records. |
| **Remediation** | The fix, or the recommended next step. |
| **Scan** | Software checking real devices automatically. **This app does not scan.** |
| **Compliance** | Meeting an official security standard. **This app does not prove it.** |

## Five likely questions

**1. "Does it check the actual computers?"**
"No. It evaluates recorded values rather than checking real devices. Real-device verification would need authorized device or management evidence. Keeping an inventory helps establish what needs to be checked."

**2. "Was this used by a real organization?"**
"No. It's a learning prototype, and every device in it is made up. It hasn't been used by any real organization."

**3. "Where is the data stored?"**
"Inventory records stay in LocalStorage in the current browser profile and site origin. The app has no login or inventory backend and does not upload those records. Loading the public site still requests static files from GitHub Pages. Team members do not share one inventory."

**4. "Why show 'Unknown' instead of just leaving it blank?"**
"Not knowing is a risk too. If you don't know whether a laptop has backups, you can't count on them. Showing Unknown tells someone to go check."

**5. "What would you add next?"**
"Logins so a team can share one list, and reminders when a device hasn't been checked in a while. Later, it could pull information from tools that manage devices, so people don't have to type everything."

If you don't know an answer: "That's a good question. I didn't build that part, but I'd like to look into it."


## If something goes wrong

- **The embedded video will not play:** open `story-review/Demo_Recording_73s.mp4` separately. If video playback is unavailable, describe the before and after using slide 4.
- **No internet:** the PowerPoint has its own video and images. The PDF is a static fallback. The QR destination requires internet only for someone opening the public demo.
- **PowerPoint or Keynote will not open the deck:** use `Asset_Security_Dashboard_CRC_Capstone_v2.pdf`, then play the standalone 73-second MP4.
- **Running short of time:** keep slide 4 brief, avoid repeating the demo's introduction, and preserve the closing scope sentence.

## Playback check on the presentation computer

Rendering and file validation do not prove native slideshow playback. Test this final deck manually before presenting. Native PowerPoint playback, Windows font substitution, and a complete timed human rehearsal have not been verified.

1. Turn Wi-Fi off and open the final PowerPoint in the app you will use to present.
2. Start the slideshow from slide 5. In PowerPoint, click the video once. In Keynote, use the space bar if needed.
3. Confirm that Inventory opens around 0:09, the laptop appears around 0:18, Patch status changes to Up to date around 0:38, Save completes and Healthy appears around 0:42, zero findings is visible around 0:54, the final overview appears around 1:04, and playback stops at 1:13. Silence is expected.
4. Check that the text on all six slides fits and that the slide 4 close-ups remain readable. On Windows, pay particular attention to font substitution.
5. Close any converted Keynote copy without saving over the approved PPTX. Restore Wi-Fi when done.

## Rehearsal checklist

- [ ] Test the final embedded video offline in the actual presentation app.
- [ ] Read through all six slides with a timer. Aim for 3:20 to 4:00 and finish under five minutes.
- [ ] Practice the real-world prerequisite sentence before the patch value changes.
- [ ] Let Healthy and zero findings remain visible without narrating every pointer movement.
- [ ] Copy `Offline_Presentation_Package_v2.zip` to the presentation computer or a USB drive, unpack it, and check the PDF and standalone MP4.
- [ ] If choosing a live demonstration, reset the fictional demo data first. The preferred talk uses the recording.

## Fonts and offline files

The deck keeps Helvetica Neue from the approved design. It ships with macOS. Windows may substitute a different font, so inspect there or use the PDF fallback. The offline ZIP preserves the `story-review/` paths used by this guide. It contains the deck, PDF, preferred video, natural script, guide, preview, QR image, and sample CSV. No internet is required for the slides or recording.

## Maintaining the presentation

Run commands from the repository root unless noted.

| Source or command | Purpose |
| --- | --- |
| `docs/presentation/source/presentation-story.json` | Shared visible wording and slide timing source |
| `docs/presentation/source/demo-cues.json` | Preferred recording path, SHA-256, archive hash, and video cues |
| `cd docs/presentation/source && npm run build` | Regenerate the PowerPoint and run independent package validation |
| `cd docs/presentation/source && npm run validate` | Check slide/notes/guide/script consistency, IDs, relationships, and embedded video identity |
| `docs/presentation/source/render-slides.sh <deck.pptx> <outDir>` | Render the PPTX through Keynote to PDF and six PNGs |
| `node docs/presentation/source/render-previews.mjs` | Build the final six-slide preview from those renders |
| `cd docs/presentation/source && npm run package` | Build and unpack-verify the eight-file offline package |
| `node docs/presentation/source/record-demo.mjs` | Record to `media/Demo_Recording_New.mp4`, leaving both approved recordings intact |
| `swift docs/presentation/story-review/trim-demo.swift <original.mp4> <new-output.mp4>` | Reproduce the approved 73-second edit from the hash-bound original |

After any wording or timing change, update the guide and natural script to match the shared source. The independent validator rejects inconsistent visible wording, notes, guide speech, script, timings, or cues. After a video change, inspect the actual footage and update the hash-bound cue manifest before rebuilding. Do not overwrite the archived original.
