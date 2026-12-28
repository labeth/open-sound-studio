import("stdfaust.lib");
declare name "New Tremolo";
declare author "";
declare license "GPL-3.0-or-later";
declare version "1.0.0";
declare description "Volume moved by an oscillator, in time with the song if you like.";
declare helix_class "modulation";
declare tags "tremolo,sync";

rate  = hslider("[01]Rate[unit:Hz][scale:log]", 4.5, 0.2, 12, 0.01);
depth = hslider("[02]Depth[unit:%]", 60, 0, 100, 1) * 0.01;
shape = hslider("[03]Shape[tooltip:Sine to square]", 2, 0, 10, 0.1);
width = hslider("[04]Width[unit:%][tooltip:Left against right]", 0, 0, 100, 1) * 0.005;
sync  = nentry("[05]Sync[style:menu{'Off':0;'1/16T':1;'1/32.':2;'1/16':3;'1/8T':4;'1/16.':5;'1/8':6;'1/4T':7;'1/8.':8;'1/4':9;'1/2T':10;'1/4.':11;'1/2':12;'1/1T':13;'1/2.':14;'1/1':15}]", 0, 0, 15, 1);
tempo = nentry("tempo[hidden:1][unit:bpm]", 120, 20, 300, 0.1);

// Length of each choice in quarter notes; the unit writes its tempo to `tempo`.
beats = waveform{1, 0.16667, 0.1875, 0.25, 0.33333, 0.375, 0.5, 0.66667, 0.75, 1, 1.33333, 1.5, 2, 2.66667, 3, 4},
        max(0, min(15, int(sync))) : rdtable;
hz    = select2(sync > 0, rate, tempo / 60 / beats);

lfo(p) = sin(2 * ma.PI * ma.frac(os.phasor(1, hz) + p)) * (1 + shape) : ma.tanh : /(ma.tanh(1 + shape));
amp(p) = 1 - depth * 0.5 * (1 + lfo(p));

process = _ <: *(amp(0)), *(amp(width));
