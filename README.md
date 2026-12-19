Vansh VM
========

A virtual machine that runs in your browser (v86 x86 emulator + SeaBIOS).
Upload a lightweight ISO, install it to your laptop, and boot it any time.

Run
---
    npm install
    npm run dev        # open the printed localhost URL

Use
---
1. UPLOAD ISO / IMAGE (or drag a file in). Pick name, type and RAM.
2. RUN NOW   - boots straight from the file, nothing is copied.
   INSTALL NOW - copies it into your local Vansh VM folder (progress bar).
3. Press START. Next time you open Vansh VM the installed OS is listed and the
   last one used is selected automatically; it loads from the folder, no upload.

Where installs go (STORAGE section)
-----------------------------------
- Default: browser storage on your laptop (works in Firefox, Chrome, Edge).
- CHOOSE FOLDER (Chrome / Edge / Brave): pick a real folder; Vansh VM creates
  a `VanshVM` folder inside it. After a browser restart press RECONNECT FOLDER
  once to re-grant access.
- Firefox cannot pick real folders, so it always uses browser storage.

What will boot
--------------
v86 emulates a 32-bit x86 PC, so use small i386/i686 images: Tiny Core,
Alpine (x86), SliTaz, Damn Small Linux, KolibriOS, FreeDOS, Linux Lite-style
old 32-bit ISOs. 64-bit-only ISOs, Windows 10/11 and modern desktop distros
will not boot. Changes inside the guest are not saved between runs.

Built-in OS
-----------
`public/isos/vansh-os.iso` is the bundled default (see src/config/operatingSystems.ts).
