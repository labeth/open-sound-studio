import("stdfaust.lib");
declare name "New EQ";
declare author "";
declare license "GPL-3.0-or-later";
declare version "1.0.0";
declare description "Three bands and two cuts.";
declare helix_class "eq";
declare tags "parametric";

low   = hslider("[01]Low[unit:dB]", 0, -15, 15, 0.1);
mid   = hslider("[02]Mid[unit:dB]", 0, -15, 15, 0.1);
freq  = hslider("[03]Mid Freq[unit:Hz][scale:log]", 800, 120, 6000, 1);
high  = hslider("[04]High[unit:dB]", 0, -15, 15, 0.1);
cut   = hslider("[05]Low Cut[unit:Hz][scale:log]", 30, 20, 400, 1);
level = hslider("[06]Level[unit:dB]", 0, -24, 12, 0.1) : ba.db2linear;

band = fi.highpass(2, cut) : fi.low_shelf(low, 160) : fi.peak_eq_cq(mid, freq, 1.1)
     : fi.high_shelf(high, 3500) : *(level);
process = band, band;
