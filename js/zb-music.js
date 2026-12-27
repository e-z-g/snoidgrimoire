/* zb-music.js -- a tune played, through QuickTime's instruments.
   =========================================================================
   A tMID contains notes and never a sound. On a Mac the game handed its tunes
   to QuickTime, which played them through QuickTime Musical Instruments,
   Roland's samples; on Windows they went to whatever MIDI device the
   machine had, so there is no one sound to call the game's there. The
   instruments and the synthesis are grimoire's (js/mac-qtmusic.js, where
   the comments cover how each is read and what is missing), made for Cythera's QTMA
   tunes; a MIDI file is made into such a tune as in grimoire's
   MIDI import (midiToQtma).

   WHICH SET. One copy is within a web page's reach, QuickTime 3's (1998, 235
   instruments, the Windows installer archive.org serves). The game is of
   1996, when a Mac had QuickTime 2.1 or 2.5, whose set was smaller (61 in
   2.5, by grimoire's count): a Mac of the game's year sounded like that
   one, and one with QuickTime 3 or later like this. Not compared with a
   recording of either.

   The DOM is not used here. LOAD ORDER: after mac-qtmusic.js and zb-mohawk.js. */

/* QTMA's controller numbers, by name for midiToQtma. In grimoire
   they are in its page's script (page-export.js, QTC), which this site
   does not copy; these are that table, not MIDI's numbers. */
const QTC = { ModWheel: 1, Breath: 2, Foot: 4, Volume: 7, Balance: 8, Pan: 10,
  Expression: 11, PitchBend: 32, AfterTouch: 33, PartTranspose: 40,
  TuneTranspose: 41, Sustain: 64, Portamento: 65, Sostenuto: 66, SoftPedal: 67,
  Reverb: 91, Tremolo: 92 };

/* The fields of a tune's part with no word for them in a MIDI file, copied
   in midiToQtma from a model tune: QuickTime's built-in synthesizer, unnamed. */
function zbTuneModel() {
  return qtmaWrite([{ part: 0, channel: 1, info: new Uint8Array(8), synthType: new Uint8Array(4), synthName: qtmaStr31(''),
                      instName: qtmaStr31(''), instrument: 1, gm: 1 }], [], {});
}
/* A tMID's MIDI file in the form for qtmaRender: { events, tones, parts,
   notes, seconds, dropped }. Expression is left out, as the Mac program
   leaves it out: QTM_ChangeControler (CODE 2 0x4400) skips controllers
   100, 101, 6 and 11 and passes the rest to QuickTime. Only Hotel
   Dimensia's tunes (30020-30023) set it, to 90 on every part, which would
   make them 6 dB quieter than in the game. */
function zbTuneFromMidi(midiFile, lib) {
  const made = midiToQtma(midiFile, { like: zbTuneModel(), unitsPerSecond: QTMA_UNITS_PER_SECOND,
    name: lib ? (n => lib.has(n) ? lib.get(n).name : '') : null });
  const t = qtmaTune(made.data);
  const events = t.seq.events.filter(e => !(e.k === 'ctl' && e.ctl === QTC.Expression));
  return { events, tones: t.tones, parts: made.parts, notes: made.notes, seconds: made.seconds, dropped: made.dropped };
}
/* The tune as a WAV: { wav, seconds, missing, tune }. It plays at QuickTime's
   output level (quicktimeLevel), so each tune is as loud against the others
   as in the game, which starts every tune at one music volume. */
function zbTuneWav(midiFile, lib) {
  const tune = zbTuneFromMidi(midiFile, lib);
  const r = qtmaRender(tune.events, tune.tones, lib, { unitsPerSecond: QTMA_UNITS_PER_SECOND, quicktimeLevel: true });
  return { wav: qtmaWav(r), seconds: r.left.length / r.rate, missing: r.missing, tune };
}
