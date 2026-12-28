import("stdfaust.lib");
declare name "New Reverb";
declare author "";
declare license "GPL-3.0-or-later";
declare version "1.0.0";
declare description "Eight delay lines that feed each other.";
declare helix_class "reverb";
declare tags "hall";

decay = hslider("[01]Decay[unit:s][scale:log]", 2.4, 0.3, 12, 0.1);
damp  = hslider("[02]Damping[unit:Hz][scale:log]", 5200, 800, 14000, 10);
pre   = hslider("[03]Pre Delay[unit:ms]", 18, 0, 120, 1) * 48;
mix   = hslider("[04]Mix[unit:%]", 30, 0, 100, 1) * 0.01;

wet = _ <: _, _ : par(i, 2, de.delay(8192, pre)) : re.zita_rev1_stereo(0, 200, damp, decay * 1.1, decay, 48000);
process(x) = x <: (wet : *(mix), *(mix)), (*(1 - mix), *(1 - mix)) :> _, _;
