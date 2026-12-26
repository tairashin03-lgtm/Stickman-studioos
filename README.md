# Stickman Studio

A phone-first, browser-based stickman video editor.

## Use it

Open `index.html` in a modern browser. On Android, use Chrome over HTTPS (for example, when hosted with GitHub Pages) so the browser can ask for microphone permission.

1. Edit the default scene or add more scenes. Choose a background, stickman action, and color for each one.
2. Add on-screen text to each scene. Each scene plays for four seconds.
3. Write a narration script and copy it into VoiceStudio Speak. Generate the AI narration there, export/share its audio file, then return here and tap **Import AI voice audio**. Recording directly with the phone microphone is also available.
4. Preview, then export the package.

The ZIP download contains a WebM video with the narration and burned-in captions, the source narration audio, an SRT captions file, and editable project JSON. Projects are saved in the current browser on the current device. VoiceStudio generates speech on the device; this editor imports its exported audio instead of calling a cloud voice service.
