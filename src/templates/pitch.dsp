import("stdfaust.lib");
declare name "New Octaver";
declare author "";
declare license "GPL-3.0-or-later";
declare version "1.0.0";
declare description "Pitch shifted voices beside the note.";
declare helix_class "pitch";
declare tags "octave,harmony";

shift = hslider("[01]Interval[unit:st]", -12, -24, 24, 1);
fine  = hslider("[02]Fine[unit:ct]", 0, -50, 50, 1);
voice = hslider("[03]Voice[unit:dB]", -3, -40, 6, 0.1) : ba.db2linear;
dry   = hslider("[04]Dry[unit:dB]", 0, -40, 6, 0.1) : ba.db2linear;
win   = hslider("[05]Window[unit:ms]", 45, 15, 90, 1) * 48;

process = _ <: *(dry), (ef.transpose(win, win * 0.5, shift + fine * 0.01) : *(voice)) :> _;
