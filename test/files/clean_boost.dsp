// SPDX-License-Identifier: GPL-3.0-or-later
declare name "Clean Boost";
declare author "open-helixlt contributors";
declare license "GPL-3.0-or-later";
declare version "1.0.0";
declare description "Plain gain, for the tests of the studio";
declare helix_class "utility";
declare helix_module "org.open-helixlt.test.clean-boost";
declare tags "test,boost";
import("stdfaust.lib");

gain = hslider("[01]Gain[style:knob][unit:dB][tooltip:Level of the output]", 0, -12, 12, 0.5) : ba.db2linear : si.smoo;
process = *(gain);
