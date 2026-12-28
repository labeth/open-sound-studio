import("stdfaust.lib");
declare name "New Delay";
declare author "";
declare license "GPL-3.0-or-later";
declare version "1.0.0";
declare description "A repeating echo that gets darker.";
declare helix_class "delay";
declare tags "echo";

time  = hslider("[01]Time[unit:ms][scale:log]", 380, 20, 1000, 1);
fb    = hslider("[02]Repeats[unit:%]", 38, 0, 95, 1) * 0.01;
tone  = hslider("[03]Tone[unit:Hz][scale:log]", 3200, 500, 12000, 10);
wob   = hslider("[04]Wobble", 2, 0, 10, 0.1) * 3;
mix   = hslider("[05]Mix[unit:%]", 35, 0, 100, 1) * 0.01;

samples = time * 48 : si.smooth(ba.tau2pole(0.15));
echo(d) = (+ : de.fdelay(65536, d + wob * (1 + os.osc(0.7))) : fi.lowpass(1, tone) : fi.highpass(1, 90)) ~ *(fb);

process = _ <: (*(1 - mix * 0.5) + echo(samples) * mix), (*(1 - mix * 0.5) + echo(samples * 1.007) * mix);
