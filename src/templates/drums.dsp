import("stdfaust.lib");
declare name "New Drum Kit";
declare author "";
declare license "GPL-3.0-or-later";
declare version "1.0.0";
declare description "Kick, snare, tom and hats, all synthesised.";
declare helix_class "drums";
declare tags "electronic";

// A button on a key gets the velocity (0..1] for one block when its note is played.
kickHit  = button("kick[midi:key 36][hidden:1]");
snareHit = button("snare[midi:key 38][hidden:1]");
tomHit   = button("tom[midi:key 45][hidden:1]");
hatHit   = button("hat[midi:key 42][hidden:1]");
openHit  = button("open[midi:key 46][hidden:1]");

kTune = hslider("[01]Kick Tune[unit:Hz]", 50, 30, 90, 0.5);
kLen  = hslider("[02]Kick Decay[unit:ms]", 320, 80, 900, 5) * 0.001;
sTone = hslider("[03]Snare Tone[unit:Hz]", 190, 120, 320, 1);
snap  = hslider("[04]Snare Snap[unit:%]", 60, 0, 100, 1) * 0.01;
hLen  = hslider("[05]Hat Decay[unit:ms]", 45, 10, 200, 1) * 0.001;
level = hslider("[06]Level[unit:dB]", -3, -40, 6, 0.1) : ba.db2linear;

trig(b) = (b > 0) & (b' <= 0);
vel(b)  = ba.sAndH(trig(b), b);
fall(t, b) = en.ar(0.0005, t, trig(b)) : ^(2);

kick  = os.oscsin(kTune * (1 + 5 * fall(0.07, kickHit))) * fall(kLen, kickHit) * vel(kickHit);
snare = (os.oscsin(sTone) * fall(0.12, snareHit) * 0.6
       + (no.noise : fi.highpass(1, 1400)) * fall(0.2, snareHit) * snap) * vel(snareHit);
tom   = os.oscsin(110 * (1 + 0.8 * fall(0.09, tomHit))) * fall(0.4, tomHit) * vel(tomHit);
metal = no.noise : fi.highpass(4, 7500);
hats  = metal * 0.5 * max(fall(hLen, hatHit) * vel(hatHit), fall(0.45, openHit) * vel(openHit));

process = (kick + snare * 0.8 + tom * 0.8 + hats) * level <: _, _;
