import type { Dict } from './index.ts';

/**
 * Landing page copy. The slogan lives in common.ts (brand.slogan)
 * and stays in English in both languages on purpose.
 */
export const landingMessages: Dict = {
  'landing.a11y.newTab': 'opens in a new tab',

  'landing.copy.action': 'Copy',
  'landing.copy.done': 'Copied!',
  'landing.copy.failed': 'Copy failed',
  'landing.copy.failedHint': 'Your browser blocked clipboard access. Select the text and press Ctrl+C (Cmd+C on macOS).',

  'landing.nav.label': 'Main',
  'landing.nav.home': 'Clawfice — back to top',
  'landing.nav.skip': 'Skip to content',
  'landing.nav.features': 'Features',
  'landing.nav.mole': 'The Mole',
  'landing.nav.install': 'Install',
  'landing.nav.faq': 'FAQ',
  'landing.nav.github': 'Clawfice on GitHub',
  'landing.nav.openOffice': 'Open office',
  'landing.nav.openMenu': 'Open menu',
  'landing.nav.closeMenu': 'Close menu',
  'landing.nav.privacy': 'Privacy',

  'landing.tour.overview.title': 'Your agents say the tests pass. This office checks.',
  'landing.tour.overview.body':
    'Clawfice shows Claude Code, Codex, Hermes and OpenClaw as people in a 3D office on your own computer. You see who is working, who is stuck, who needs you, and whose work was tested.',
  'landing.tour.cta.demo': 'Walk into the demo',
  'landing.tour.cta.install': 'Install it',
  'landing.tour.free': 'Free and open source. No account, no telemetry.',
  'landing.tour.simulated': 'The agents on this page are simulated.',
  'landing.tour.proof.title': 'A green tick has to be earned',
  'landing.tour.proof.body': 'An agent gets one only when tests passed after its last change. Every finished piece of work says where it stands:',
  'landing.tour.proof.passed': 'Tests passed',
  'landing.tour.proof.stale': 'Changed since the last test',
  'landing.tour.proof.unbacked': 'Says tests pass, but no passing run was seen',
  'landing.tour.proof.failed': 'Tests failed',
  'landing.tour.clash.title': 'Two agents, one file',
  'landing.tour.clash.body':
    'When two agents change the same file, a line joins their desks, even if they work in separate git worktrees. And when one keeps failing the same test, the office tells you before it burns another hour.',
  'landing.tour.review.title': 'Read the riskiest change first',
  'landing.tour.review.body': 'Finished work lands in a tray on the review desk. Failed and untested work goes on top, so you know where to start.',
  'landing.tour.mole.title': 'Would you spot a planted bug?',
  'landing.tour.mole.body':
    'After the tenth change that looks fine, it is easy to stop reading. The Mole is a game that keeps you honest: some of the changes you review get one extra bug. If you approve it, the lights go out and one of your agents takes a bow.',
  'landing.tour.mole.wrote': 'What the agent wrote',
  'landing.tour.mole.shown': 'What the Mole shows you',
  'landing.tour.mole.cta': 'Play it in the demo',
  'landing.tour.mole.note':
    'Off until you switch it on in the settings. Only the copy on your screen changes, never the agent’s work. For now it plays in the demo, with made-up code.',
  'landing.tour.replay.title': 'Go to bed. Watch it back in 30 seconds.',
  'landing.tour.replay.body':
    'The replay skips the quiet hours and stops at failures, clashes and work nobody tested. The office follows your clock, so late sessions get lamplight.',
  'landing.tour.replay.cta': 'See it in the demo',

  'landing.install.title': 'Move in',
  'landing.install.lead': 'Everything runs on your computer. Agents you already have keep working the way they do now.',
  'landing.install.pick': 'Which agent do you use?',
  'landing.install.get': 'Get Clawfice',
  'landing.install.connect': 'Connect your agent',
  'landing.install.start': 'Open the office',
  'landing.install.note.claude':
    'Choose 1 to connect all your projects, or 2 for a single one. Then start a new Claude Code session: it walks in through the door.',
  'landing.install.note.codex': 'Then open /hooks in Codex and trust the new hooks. Codex ignores them until you do.',
  'landing.install.note.hermes': 'Then start a new Hermes session: it walks in through the door.',
  'landing.install.note.openclaw':
    'OpenClaw asks to allow conversation access. Clawfice uses it to see that a turn ended and whether the last message says tests pass.',
  'landing.install.needs': 'You need Node.js 20.19 or newer, Git, and a browser with WebGL. You can connect more than one agent.',
  'landing.install.docs': 'Installation guide, with notes for Windows',

  'landing.privacy.title': 'It knows the tests passed. It never sees your code.',
  'landing.privacy.lead': 'A small script next to your agent looks at each event, throws away everything private and passes on the rest.',
  'landing.privacy.caption': 'What happens to one event, after Claude Code ran your tests:',
  'landing.privacy.dropped': 'Dropped:',
  'landing.privacy.path':
    'The rest goes to a service on your own computer (127.0.0.1), and from there to the office in your browser. It stays in memory for up to 24 hours and is never written to disk.',
  'landing.privacy.chat':
    'One thing is different: if you turn on the optional chat with your agents, the messages you type there go to Claude Code and Anthropic.',
  'landing.privacy.docs': 'Every field that is sent',

  'landing.faq.title': 'Questions, answered',
  'landing.faq.cost.q': 'Does it cost anything or use AI tokens?',
  'landing.faq.cost.a':
    'No. Clawfice is free and open source, and it only reads events from your agents. The one exception is the optional agent chat (off by default), which asks Claude Code and uses tokens. Your Claude Code usage is billed by Anthropic as usual, exactly the same with or without Clawfice.',
  'landing.faq.performance.q': 'Will it slow down Claude Code?',
  'landing.faq.performance.a':
    'No. Hooks run in the background, so Claude Code does not wait for them while it works. Only the ones at the end of a turn or session are waited for, about 0.1 s. The hook has short timeouts, always exits with code 0 and prints nothing. If the office is not running, it simply does nothing.',
  'landing.faq.windows.q': 'Does it work on Windows?',
  'landing.faq.windows.a':
    'Yes — Windows is a first-class target. It works with PowerShell and Git Bash as the hook shell, and also on macOS and Linux. The installer writes paths with forward slashes and quotes so the same command works in every shell.',
  'landing.faq.unknown.q': 'Why does an agent show “unknown”?',
  'landing.faq.unknown.a':
    'Unknown means “not enough information”, not “broken”. It appears when a working agent sends no events for 5 minutes — for example a long reasoning step, or a terminal closed without SessionEnd. The next event brings it back.',
  'landing.faq.demo.q': 'What is the difference between demo and live mode?',
  'landing.faq.demo.a':
    'Live mode shows your real agent sessions through the local service. Demo mode runs a simulator entirely in your browser and is always labeled “DEMO MODE — SIMULATED DATA”. The hosted website only offers demo mode.',
  'landing.faq.mole.q': 'What is the Mole?',
  'landing.faq.mole.a':
    'An optional game that helps you stay alert when you review. Some of the changes you read get one extra bug, only in the copy on your screen. Approve it and the lights go out, and an agent takes a bow. You always see right away what the agent really wrote. It is off until you switch it on in the settings, and for now it only works in the demo, with made-up code.',
  'landing.faq.providers.q': 'Does it support Codex, Gemini CLI or other agents?',
  'landing.faq.providers.a':
    'Claude Code, Hermes, Codex and OpenClaw. Adapters for OpenCode and Gemini CLI are on the roadmap, and contributions are welcome.',
  'landing.faq.uninstall.q': 'How do I uninstall it?',
  'landing.faq.uninstall.a':
    'Run npm run uninstall. It removes only the Clawfice hook entries (backing up each settings file first) and the copied hook script; add --purge-data to also delete ~/.clawfice. Then delete the cloned folder.',

  'landing.credits.title': 'A fork of Agent Office 3D',
  'landing.credits.body':
    'Vitor Menoli made Agent Office 3D and shared it under the MIT license. The 3D office, its agent characters, the first-person view and the Claude Code connection come from there. Clawfice started as a copy and is now developed separately.',
  'landing.credits.new': 'What Clawfice adds',
  'landing.credits.proof.title': 'Proof of done',
  'landing.credits.proof.body':
    'Finished work is checked against the tests that really ran. The original shows that an agent stopped, not whether its work holds up.',
  'landing.credits.trouble.title': 'Early warnings',
  'landing.credits.trouble.body':
    'You hear about two agents changing the same file, and about an agent going in circles.',
  'landing.credits.review.title': 'A review desk and a replay',
  'landing.credits.review.body':
    'Finished work is sorted by risk, and you can watch what you missed in 30 seconds.',
  'landing.credits.mole.title': 'The Mole',
  'landing.credits.mole.body':
    'An optional game that hides a bug in the changes you review, to keep you alert. Off by default, and only in the demo for now.',
  'landing.credits.agents.title': 'More than Claude Code',
  'landing.credits.agents.body':
    'Codex, Hermes and OpenClaw work here too.',
  'landing.credits.team.title': 'A livelier office',
  'landing.credits.team.body':
    'Lead agents walk over to brief their subagents, ideas appear on a hologram, and there is a break area with a hamster wheel.',
  'landing.credits.look.title': 'A new building',
  'landing.credits.look.body':
    'Raw concrete, light that follows your clock, and much smoother 3D.',
  'landing.credits.contributing': 'How to contribute',
  'landing.credits.original': 'The original Agent Office 3D',
  'landing.credits.source': 'Source code',
  'landing.credits.adapter': 'Ask for another agent',

  'landing.footer.navLabel': 'Project links',
  'landing.footer.license': 'MIT License',
  'landing.footer.privacy': 'Privacy',
  'landing.footer.security': 'Security',
  'landing.footer.attributions': 'Attributions',
  'landing.footer.changelog': 'Changelog',
  'landing.footer.madeBy': 'Made by',
  'landing.footer.basedOn': 'Based on Agent Office 3D by',
  'landing.footer.mit': 'Released under the MIT License.',
  'landing.footer.pagesBuild': 'Hosted demo build — no backend, simulated data only.',
  'landing.footer.disclaimer':
    'Clawfice is an independent open source project. It is not affiliated with, endorsed by or sponsored by Anthropic. “Claude” and “Claude Code” are trademarks of Anthropic, PBC. All other trademarks belong to their respective owners.',
};
