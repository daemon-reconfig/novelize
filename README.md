# Novelize

Read any **PDF, EPUB, TXT or HTML** file as a comfortable web novel, on your phone or your computer.

- **Reflowed text.** PDFs are rebuilt into real paragraphs and chapters: headers, footers and page numbers are removed, hyphenation is joined back up, and chapters come from the outline or are detected automatically. EPUBs use their own table of contents.
- **Three ways to read:** infinite scroll, one chapter at a time, or pages (tap or swipe).
- **The text gets the screen.** Tap anywhere to slide the controls up from the bottom; tap again to hide them.
- **Make it yours:** 7 themes plus custom colours, 10 fonts, and controls for size, line height, paragraph spacing, margins, width, weight, brightness, justify and indent.
- **Translate** to 40+ languages, chapter by chapter. Translations are cached, the next chapter is translated ahead of time, and you can show the translation alone or next to the original.
- **Terms / glossary.** Select a word, tap "Add as term", and it is replaced and highlighted everywhere in the book. This is the easy way to fix machine-translated names.
- **Read aloud** with your device's voices; the current paragraph is highlighted as it's read.
- **Local-first.** Books, reading progress, terms and translations live in your browser (IndexedDB). There are no accounts and no server.
- **Peer-to-peer community library.** Mark books as shared, then go online in the public library or in a private, password-protected room. Other readers download books **directly from your browser** over WebRTC, in chunks, from several peers at once when more than one shares a book, and each download is checked against the book's SHA-256 hash. Public Nostr relays (via [Trystero](https://github.com/dmotz/trystero)) are used only so peers can find each other.
- **Linked folders.** Paste a public Google Drive or MEGA folder link and its books appear on your shelf straight away. Each book is fetched and converted only the first time you open it. MEGA files are decrypted on your device; Drive files stream through a small Vercel function, because Google blocks direct cross-site downloads from browsers.
- **Ask your library.** Bring your own Claude key, or any OpenAI-compatible endpoint (OpenRouter, Groq, a local Ollama). An agent in your browser searches and reads your books with tools and answers with citations that jump to the passage. Spoiler-free mode limits it to chapters you've already read.
- Installable as a PWA and works offline after the first visit.

## Develop

```bash
npm install
npm run dev          # http://localhost:3000
```

Test P2P between two tabs without the internet: open `/?p2p=local` in both tabs.

## Deploy

Hosted on Vercel (Next.js with two small API routes for Google Drive):

```bash
npx vercel deploy --prod
```

Only share books you have the right to share.
