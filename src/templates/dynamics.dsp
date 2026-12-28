import("stdfaust.lib");
declare name "New Compressor";
declare author "";
declare license "GPL-3.0-or-later";
declare version "1.0.0";
declare description "Feed-forward compressor with a gain reduction meter.";
declare helix_class "dynamics";
declare tags "compressor";

thresh  = hslider("[01]Threshold[unit:dB]", -26, -60, 0, 0.5);
ratio   = hslider("[02]Ratio[scale:log]", 4, 1, 20, 0.1);
attack  = hslider("[03]Attack[unit:ms][scale:log]", 8, 0.1, 100, 0.1) * 0.001;
release = hslider("[04]Release[unit:ms][scale:log]", 120, 10, 1000, 1) * 0.001;
mix     = hslider("[05]Mix[unit:%]", 100, 0, 100, 1) * 0.01;
level   = hslider("[06]Makeup[unit:dB]", 3, 0, 24, 0.1) : ba.db2linear;

meter = _ <: attach(_, hbargraph("[07]Reduction[unit:dB]", -24, 0));
gr(x) = min(0, (thresh - ba.linear2db(max(1e-5, an.amp_follower_ud(attack, release, x)))) * (1 - 1 / ratio)) : meter;
comp(x) = x * ba.db2linear(gr(x)) * level;

process(x) = x * (1 - mix) + comp(x) * mix;
