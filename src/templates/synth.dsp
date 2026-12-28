import("stdfaust.lib");
declare name "New Synth";
declare author "";
declare license "GPL-3.0-or-later";
declare version "1.0.0";
declare description "Two oscillators into a filter with an envelope.";
declare helix_class "synth";
declare tags "analog,bass";

declare nvoices "6";

// One voice. The unit makes the voices and sets freq, gain, gate and bend.
freq = hslider("freq", 220, 20, 8000, 0.01);
gain = hslider("gain", 0.7, 0, 1, 0.01);
gate = button("gate");
bend = hslider("bend", 0, -24, 24, 0.01);

cutoff = hslider("[01]Cutoff[unit:Hz][scale:log]", 900, 60, 12000, 1);
reso   = hslider("[02]Resonance[unit:%]", 25, 0, 95, 1) * 0.01;
sweep  = hslider("[03]Env Amount[unit:oct]", 3, 0, 6, 0.1);
decay  = hslider("[04]Decay[unit:ms][scale:log]", 450, 20, 5000, 1) * 0.001;
detune = hslider("[05]Detune[unit:ct]", 9, 0, 50, 0.5);
level  = hslider("[06]Level[unit:dB]", -8, -40, 6, 0.1) : ba.db2linear;

attack  = hslider("v:[10]Envelope/[01]Attack[unit:ms][scale:log]", 4, 1, 3000, 1) * 0.001;
hold    = hslider("v:[10]Envelope/[02]Sustain[unit:%]", 40, 0, 100, 1) * 0.01;
release = hslider("v:[10]Envelope/[03]Release[unit:ms][scale:log]", 260, 5, 5000, 1) * 0.001;

f   = freq * ba.semi2ratio(bend);
env = en.adsr(attack, decay, hold, release, gate);
osc = os.sawtooth(f) + os.sawtooth(f * ba.semi2ratio(detune * 0.01)) + os.square(f * 0.5) * 0.4;
fc  = min(16000, cutoff * pow(2, env * sweep));

process = osc * 0.3 : fi.svf.lp(fc, 0.6 + reso * reso * 12) : *(env * gain * level) <: _, _;
