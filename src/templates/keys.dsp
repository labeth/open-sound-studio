import("stdfaust.lib");
declare name "New Keys";
declare author "";
declare license "GPL-3.0-or-later";
declare version "1.0.0";
declare description "An electric piano made of two operators.";
declare helix_class "keys";
declare tags "electric piano";

declare nvoices "12";

freq = hslider("freq", 220, 20, 8000, 0.01);
gain = hslider("gain", 0.7, 0, 1, 0.01);
gate = button("gate");

tine  = hslider("[01]Tine[tooltip:Metal in the attack]", 4, 0, 10, 0.1) * 0.1;
body  = hslider("[02]Body", 5, 0, 10, 0.1) * 0.1;
decay = hslider("[03]Decay[unit:s][scale:log]", 3.2, 0.3, 12, 0.1);
trem  = hslider("[04]Tremolo[unit:%]", 30, 0, 100, 1) * 0.01;
rate  = hslider("[05]Rate[unit:Hz]", 5.2, 0.5, 9, 0.1);
level = hslider("[06]Level[unit:dB]", -4, -40, 6, 0.1) : ba.db2linear;

long  = en.adsr(0.002, decay * min(1, 330 / freq), 0, 0.22, gate);
short = en.ar(0.001, 0.28, gate);
bell  = os.osc(freq * 14) * short * tine * gain * 0.35;
tone  = sin(2 * ma.PI * os.phasor(1, freq) + bell * 4 + body * 1.6 * gain * long * os.osc(freq));

process = tone * long * gain * level * 0.5 <: _, _;
effect  = _ * (1 - trem * 0.5 * (1 + os.osc(rate))), _ * (1 - trem * 0.5 * (1 - os.osc(rate)));
