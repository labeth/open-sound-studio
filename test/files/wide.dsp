// SPDX-License-Identifier: GPL-3.0-or-later
// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
declare name "Wide";
declare author "open-helixlt contributors";
declare license "GPL-3.0-or-later";
declare version "1.0.0";
declare description "Two channels, each with its own gain";
declare helix_class "modulation";
declare helix_module "org.open-helixlt.test.wide";
gain = hslider("Gain", 1, 0, 2, 0.01);
process = *(gain), *(2 - gain);
