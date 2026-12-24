<script lang="ts">
  // One envelope for each person who gets out here.
  let { envelopes }: { envelopes: 1 | 2 } = $props()
  const columns = [0, 1, 2, 3, 4, 5]
</script>

<svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
  <defs>
    <linearGradient id="hr-wall" x2="0" y2="1"><stop stop-color="#7b8279" /><stop offset="1" stop-color="#4e564f" /></linearGradient>
    <linearGradient id="hr-floor" x2="0" y2="1"><stop stop-color="#4a504a" /><stop offset="1" stop-color="#232825" /></linearGradient>
    <linearGradient id="hr-desk" x2="0" y2="1"><stop stop-color="#86705a" /><stop offset="1" stop-color="#4d3e31" /></linearGradient>
    <linearGradient id="hr-glass" x2="1" y2="1"><stop stop-color="#7fa69d" /><stop offset="1" stop-color="#26403b" /></linearGradient>
    <radialGradient id="hr-glow"><stop stop-color="#ffc56b" stop-opacity="0.75" /><stop offset="1" stop-color="#ffc56b" stop-opacity="0" /></radialGradient>
    <linearGradient id="hr-suit" x2="1"><stop stop-color="#39423f" /><stop offset="1" stop-color="#59605a" /></linearGradient>
  </defs>
  <path fill="#343b36" d="M0 0H1600V900H0Z" />
  <path fill="url(#hr-wall)" d="M330 110H1270V600H330Z" />
  <path fill="#59615a" d="M0 0L330 110V600L0 830Z" />
  <path fill="#464e48" d="M1600 0L1270 110V600L1600 830Z" />
  <path fill="#3b423d" d="M0 0H1600L1270 110H330Z" />
  <path fill="url(#hr-floor)" d="M330 600H1270L1600 830V900H0V830Z" />
  <path fill="none" stroke="#3f4741" stroke-width="2" d="M565 110V600M800 110V600M1035 110V600M330 355H1270M0 415L330 355M165 55V715" opacity="0.7" />
  {#each [448, 682, 918, 1152] as x (x)}<circle cx={x} cy="232" r="5" fill="#3f4741" /><circle cx={x} cy="478" r="5" fill="#3f4741" />{/each}
  <path fill="#eef7ee" d="M560 38H790L784 66H580ZM810 38H1040L1020 66H816Z" />
  <path fill="#eef7ee" opacity="0.1" d="M560 66H1040L1270 600H330Z" />

  <path fill="#1c2421" d="M1325 150L1565 85V560L1325 505Z" />
  <path fill="url(#hr-glass)" d="M1337 162L1553 104V544L1337 493Z" />
  <path fill="#36504a" d="M1385 149L1420 140V513L1385 505ZM1476 125L1520 113V536L1476 526Z" />
  <path fill="#e9fff4" opacity="0.8" d="M1345 205L1380 197V206L1345 214ZM1430 184L1470 175V186L1430 195Z" />

  <g transform="translate(650 150)">
    <path fill="#2f3632" d="M6 8H306V172H6Z" /><path fill="#d5d6cb" d="M0 0H300V164H0Z" stroke="#8b7a55" stroke-width="5" />
    {#each columns as step (step)}
      <path fill={step % 2 ? '#8b9188' : '#6d746c'} d="M{38 + step * 38} {128 - step * 19}h37V148h-37Z" />
    {/each}
  </g>
  <path fill="#8c9389" d="M430 400H1170V560H430Z" /><path fill="#a5aba1" d="M420 388H1180V404H420Z" />
  <path stroke="#666e66" stroke-width="3" d="M615 404V560M985 404V560" />
  <path fill="#d9dbd1" d="M455 312H478V388H455ZM483 312H506V388H483ZM511 312H534V388H511ZM1080 346H1160V388H1080Z" />

  <!-- The coordinator keeps the light behind them, so nobody can say what they look like. -->
  <g>
    <path fill="#6b665e" d="M718 330Q800 302 882 330L892 560H708Z" />
    <path fill="url(#hr-suit)" d="M668 560Q672 432 752 412L800 440L848 412Q928 432 932 560Z" />
    <path fill="#e6e8e0" d="M770 408L800 470L830 408Z" /><path fill="#2b3330" d="M776 372H824V412L800 432L776 412Z" />
    <path fill="#2b3330" d="M752 318Q752 262 800 262Q848 262 848 318Q848 384 800 394Q752 384 752 318Z" />
    <path fill="#171d1a" d="M746 330Q738 250 800 248Q862 250 854 330Q846 286 800 284Q754 286 746 330Z" />
    <path fill="none" stroke="#e6e8e0" stroke-width="3.5" stroke-linecap="round" d="M782 361Q800 373 818 361" />
    <path fill="none" stroke="#2744a0" stroke-width="5" d="M768 416L796 500M832 416L804 500" />
    <path fill="#e6e8e0" d="M784 498H816V538H784Z" /><path fill="#2744a0" d="M790 526h5v6h-5zM797 520h5v12h-5zM804 513h5v19h-5z" />
  </g>

  <path fill="url(#hr-desk)" d="M360 590H1240V790H360Z" /><path fill="#a78d70" d="M400 540H1200L1262 596H338Z" />
  <path fill="#d9bd94" d="M338 596H1262V606H338Z" /><path fill="none" stroke="#4d3e31" stroke-width="2" opacity="0.6" d="M653 606V790M947 606V790" />
  <ellipse cx="1000" cy="568" rx="230" ry="60" fill="url(#hr-glow)" />
  <path fill="#c59a4c" d="M1090 430H1097V560H1090ZM1062 556H1126L1132 568H1056Z" /><path fill="#8a6a30" d="M952 424H1102V442H944Z" /><path fill="#fff0c9" d="M950 442H1090V448H950Z" />
  <path fill="#5f6d50" d="M452 552Q430 470 476 440Q470 480 490 500Q500 450 540 452Q520 480 528 552Z" /><path fill="#777d75" d="M450 520H532L524 562H458Z" />

  {#each envelopes === 2 ? [690, 850] : [770] as x (x)}
    <g transform="translate({x} 552)">
      <path fill="#2b2119" opacity="0.4" d="M-3 27H112L108 33H0Z" /><path fill="#eef0e7" d="M4 0H100L110 28H-6Z" />
      <path fill="none" stroke="#9fa597" stroke-width="2" d="M4 0L52 17L100 0" />
    </g>
  {/each}

  {#each [{ x: 560, flip: 1 }, { x: 1040, flip: -1 }] as { x, flip } (x)}
    <g transform="translate({x} 640) scale({flip} 1)">
      <path fill="none" stroke="#9aa19a" stroke-width="11" stroke-linejoin="round" d="M-98 70V252H98V70M-98 118H98" />
      <path fill="#6f675d" d="M-88 0Q-88 -18 -70 -18H70Q88 -18 88 0V112Q88 126 72 126H-72Q-88 126 -88 112Z" />
      <path fill="#8a8073" d="M-88 0Q-88 -18 -70 -18H70Q88 -18 88 0V8H-88Z" /><path fill="#4f4941" d="M-80 128H80L90 162H-90Z" />
    </g>
  {/each}
</svg>

<style>
  svg { position: fixed; inset: 0; width: 100%; height: 100%; background: #343b36; }
  @media (max-height: 30rem) { svg { left: 24%; } }
</style>
