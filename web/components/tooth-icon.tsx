/** Tooth outline drawn to match the Lucide icon style (Lucide has no tooth icon). */
export function ToothIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M12 5.5C10.5 4 9 3 7 3 4.5 3 3 5 3 7.5c0 2 .7 3.5 1.2 5.5.5 2 .6 4.5 1.3 6.5.3.9.8 1.5 1.5 1.5 1 0 1.3-1 1.5-2.2C8.8 17 9.2 14.5 12 14.5s3.2 2.5 3.5 4.3c.2 1.2.5 2.2 1.5 2.2.7 0 1.2-.6 1.5-1.5.7-2 .8-4.5 1.3-6.5.5-2 1.2-3.5 1.2-5.5C21 5 19.5 3 17 3c-2 0-3.5 1-5 2.5z" />
    </svg>
  );
}
