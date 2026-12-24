import { useId } from "react";

/**
 * The Underpass mark. Above the surface, an arch crossing from violet (public BNB Chain)
 * to teal (shielded Zcash). Below it, the arch's reflection: the same path, barely
 * visible. Read together, the arch and its reflection spell the U of Underpass. The
 * ember dot is the transfer, at the one point where both sides meet.
 */
export function LogoMark({ size = 32, className }: { size?: number; className?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      role="img"
      aria-label="Underpass"
    >
      <defs>
        <linearGradient
          id={`${id}-arch`}
          x1="12"
          y1="0"
          x2="52"
          y2="0"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="#C1A6CC" />
          <stop offset="0.5" stopColor="#8A86B4" />
          <stop offset="1" stopColor="#53AEA8" />
        </linearGradient>
        <linearGradient
          id={`${id}-sink`}
          x1="0"
          y1="40"
          x2="0"
          y2="62"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="#53AEA8" stopOpacity="0.55" />
          <stop offset="1" stopColor="#53AEA8" stopOpacity="0" />
        </linearGradient>
        <radialGradient
          id={`${id}-dot`}
          cx="0"
          cy="0"
          r="1"
          gradientUnits="userSpaceOnUse"
          gradientTransform="translate(32 39) scale(7)"
        >
          <stop offset="0" stopColor="#F49C43" stopOpacity="0.65" />
          <stop offset="1" stopColor="#F49C43" stopOpacity="0" />
        </radialGradient>
      </defs>
      {/* the arch, above the surface */}
      <path
        d="M13 39V27.5C13 17 21.5 8.5 32 8.5S51 17 51 27.5V39"
        stroke={`url(#${id}-arch)`}
        strokeWidth="6"
      />
      {/* inner arch: the passage */}
      <path
        d="M22 39V29C22 23.5 26.5 19 32 19S42 23.5 42 29V39"
        stroke={`url(#${id}-arch)`}
        strokeWidth="2"
        strokeOpacity="0.55"
      />
      {/* the surface */}
      <path d="M5 39H59" stroke="#FAFAFA" strokeOpacity="0.22" strokeWidth="1.25" />
      {/* the reflection: the shielded path, below */}
      <path
        d="M13 43V47C13 52.5 21.5 59 32 59S51 52.5 51 47V43"
        stroke={`url(#${id}-sink)`}
        strokeWidth="6"
      />
      {/* the transfer */}
      <circle cx="32" cy="39" r="7" fill={`url(#${id}-dot)`} />
      <circle cx="32" cy="39" r="2.75" fill="#F49C43" />
    </svg>
  );
}

/**
 * "Underpass" in Work Sans SemiBold at -0.03em tracking, drawn as one path so the name keeps its
 * own letterforms while the site loads a single text font. Sized in em, like the text it was.
 */
const WORDMARK =
  "M637 270V670Q637 805 565 872Q493 940 355 940Q217 940 145 872Q73 805 73 670V270H211V664Q211 747 247 787Q282 827 355 827Q428 827 463 787Q498 747 498 664V270Z M749 930V430H872L880 580L863 564Q875 515 901 483Q927 452 965 436Q1002 420 1047 420Q1099 420 1140 440Q1180 460 1204 501Q1227 541 1227 602V930H1090V641Q1090 577 1065 553Q1040 528 1000 528Q972 528 946 541Q919 555 903 585Q886 615 886 665V930Z M1527 940Q1465 940 1416 909Q1368 878 1340 820Q1313 762 1313 681Q1313 598 1342 540Q1371 481 1421 451Q1470 420 1532 420Q1598 420 1641 458Q1684 496 1697 556L1684 572V211H1821V930H1698L1689 778L1705 786Q1699 833 1674 868Q1649 902 1611 921Q1573 940 1527 940ZM1567 835Q1603 835 1629 817Q1655 798 1669 762Q1684 726 1684 676Q1684 628 1670 594Q1656 561 1630 543Q1604 525 1569 525Q1513 525 1482 565Q1450 604 1450 680Q1450 756 1481 796Q1512 835 1567 835Z M2167 940Q2088 940 2030 909Q1971 878 1939 820Q1907 762 1907 680Q1907 598 1939 540Q1971 482 2028 451Q2086 420 2160 420Q2236 420 2289 450Q2342 481 2370 534Q2398 586 2398 653Q2398 673 2397 691Q2396 709 2394 723H1995V628H2334L2268 652Q2268 589 2240 555Q2211 521 2159 521Q2121 521 2094 539Q2066 557 2052 592Q2038 628 2038 682Q2038 735 2054 770Q2069 804 2098 821Q2126 838 2166 838Q2210 838 2237 821Q2264 804 2279 774L2388 816Q2372 855 2340 883Q2307 911 2262 926Q2218 940 2167 940Z M2484 930V430H2603L2612 528Q2632 476 2670 448Q2709 420 2767 420Q2784 420 2798 423Q2812 426 2821 431L2805 546Q2795 542 2780 540Q2766 538 2743 538Q2713 538 2685 552Q2657 567 2639 597Q2621 626 2621 671V930Z M2876 1140V430H2999L3008 589L2991 571Q3000 527 3025 493Q3049 459 3087 439Q3125 420 3172 420Q3233 420 3281 451Q3329 482 3357 539Q3384 597 3384 679Q3384 761 3356 819Q3328 878 3280 909Q3231 940 3169 940Q3103 940 3060 903Q3016 866 3000 810L3013 789V1140ZM3129 835Q3184 835 3215 795Q3247 756 3247 680Q3247 604 3216 564Q3186 525 3131 525Q3096 525 3069 543Q3043 562 3028 596Q3013 631 3013 680Q3013 727 3027 763Q3041 798 3068 816Q3094 835 3129 835Z M3755 611Q3755 568 3730 544Q3706 520 3666 520Q3629 520 3601 539Q3573 558 3560 602L3443 566Q3460 500 3518 460Q3575 420 3672 420Q3738 420 3787 440Q3836 461 3864 502Q3891 543 3891 605V808Q3891 846 3927 846Q3944 846 3959 841L3951 926Q3925 939 3886 939Q3851 939 3823 927Q3795 915 3779 890Q3763 866 3763 829V825L3787 821Q3781 859 3754 886Q3727 912 3688 926Q3650 940 3609 940Q3558 940 3521 924Q3484 909 3464 879Q3444 849 3444 805Q3444 749 3480 714Q3516 678 3583 665L3771 627L3770 712L3650 736Q3616 743 3598 754Q3581 766 3581 792Q3581 817 3600 830Q3618 843 3644 843Q3665 843 3685 838Q3705 833 3721 822Q3737 811 3746 792Q3755 773 3755 746Z M4214 940Q4138 940 4076 913Q4013 886 3974 837L4053 757Q4077 793 4117 816Q4157 839 4212 839Q4251 839 4274 828Q4298 816 4298 791Q4298 775 4287 764Q4276 752 4243 745L4155 727Q4068 709 4032 672Q3995 636 3995 578Q3995 537 4020 501Q4044 465 4093 442Q4142 420 4215 420Q4290 420 4346 444Q4401 467 4433 513L4351 593Q4329 558 4294 540Q4258 521 4219 521Q4191 521 4171 527Q4151 533 4141 544Q4131 554 4131 570Q4131 586 4145 598Q4159 609 4196 617L4298 638Q4372 653 4404 688Q4436 724 4436 774Q4436 822 4410 860Q4385 897 4336 918Q4286 940 4214 940Z M4715 940Q4639 940 4576 913Q4514 886 4475 837L4554 757Q4578 793 4618 816Q4658 839 4713 839Q4752 839 4776 828Q4799 816 4799 791Q4799 775 4788 764Q4777 752 4744 745L4656 727Q4569 709 4532 672Q4496 636 4496 578Q4496 537 4520 501Q4545 465 4594 442Q4643 420 4716 420Q4791 420 4846 444Q4902 467 4934 513L4852 593Q4830 558 4794 540Q4759 521 4720 521Q4692 521 4672 527Q4652 533 4642 544Q4632 554 4632 570Q4632 586 4646 598Q4660 609 4697 617L4799 638Q4873 653 4905 688Q4937 724 4937 774Q4937 822 4912 860Q4886 897 4836 918Q4787 940 4715 940Z";

export function Wordmark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 4944 1173"
      width="4.944em"
      height="1.173em"
      fill="currentColor"
      aria-hidden
      className={`text-[1.15rem] ${className ?? ""}`}
    >
      <path d={WORDMARK} />
    </svg>
  );
}

export function Logo({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className ?? ""}`}>
      <LogoMark size={size} />
      <Wordmark />
    </span>
  );
}
