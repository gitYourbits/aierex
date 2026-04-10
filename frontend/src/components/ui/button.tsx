import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

/** Inside `.theme-blend-page`: blue hover accents (light), green (dark) — landing + auth. */
const tb = {
  default:
    "[.theme-blend-page_&]:transition-[box-shadow,transform] [.theme-blend-page_&]:duration-300 [.theme-blend-page_&]:motion-safe:hover:-translate-y-px [.theme-blend-page_&]:hover:shadow-[0_0_0_1px_hsl(var(--info)/0.28),0_12px_36px_-14px_hsl(var(--info)/0.22)] dark:[.theme-blend-page_&]:hover:shadow-[0_0_0_1px_hsl(var(--success)/0.32),0_12px_36px_-14px_hsl(var(--success)/0.2)]",
  outline:
    "[.theme-blend-page_&]:border-[hsl(var(--info)/0.38)] [.theme-blend-page_&]:hover:bg-[hsl(var(--info)/0.09)] [.theme-blend-page_&]:hover:border-[hsl(var(--info)/0.52)] [.theme-blend-page_&]:hover:text-foreground dark:[.theme-blend-page_&]:border-[hsl(var(--success)/0.34)] dark:[.theme-blend-page_&]:hover:bg-[hsl(var(--success)/0.1)] dark:[.theme-blend-page_&]:hover:border-[hsl(var(--success)/0.48)]",
  secondary:
    "[.theme-blend-page_&]:hover:shadow-[0_0_0_1px_hsl(var(--info)/0.2),0_8px_28px_-12px_hsl(var(--info)/0.14)] dark:[.theme-blend-page_&]:hover:shadow-[0_0_0_1px_hsl(var(--success)/0.24),0_8px_28px_-12px_hsl(var(--success)/0.14)]",
  ghost:
    "border border-transparent [.theme-blend-page_&]:hover:bg-[hsl(var(--info)/0.11)] [.theme-blend-page_&]:hover:text-foreground [.theme-blend-page_&]:hover:border-[hsl(var(--info)/0.22)] dark:[.theme-blend-page_&]:hover:bg-[hsl(var(--success)/0.12)] dark:[.theme-blend-page_&]:hover:border-[hsl(var(--success)/0.28)]",
  link: "[.theme-blend-page_&]:text-foreground/90 [.theme-blend-page_&]:hover:text-foreground [.theme-blend-page_&]:hover:decoration-[hsl(var(--info))] [.theme-blend-page_&]:hover:decoration-2 dark:[.theme-blend-page_&]:hover:decoration-[hsl(var(--success))]",
};

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: cn("bg-primary text-primary-foreground hover:bg-primary/90", tb.default),
        destructive: "bg-destructive text-destructive-foreground hover:bg-destructive/90",
        outline: cn("border border-input bg-background hover:bg-accent hover:text-accent-foreground", tb.outline),
        secondary: cn("bg-secondary text-secondary-foreground hover:bg-secondary/80", tb.secondary),
        ghost: cn("hover:bg-accent hover:text-accent-foreground", tb.ghost),
        link: cn("text-primary underline-offset-4 hover:underline", tb.link),
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-9 rounded-md px-3",
        lg: "h-11 rounded-md px-8",
        icon: "h-10 w-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />;
  },
);
Button.displayName = "Button";

export { Button, buttonVariants };
