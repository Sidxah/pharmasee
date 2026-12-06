import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-base font-medium cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2 disabled:pointer-events-none disabled:opacity-50 disabled:cursor-not-allowed [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "border border-primary bg-primary text-primary-foreground hover:underline underline-offset-4",
        destructive: "border border-primary bg-primary text-primary-foreground hover:underline underline-offset-4",
        outline:
          "border border-input bg-background text-primary hover:border-primary hover:underline underline-offset-4",
        secondary: "border border-input bg-secondary text-secondary-foreground hover:border-primary",
        ghost: "text-primary hover:underline underline-offset-4",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default: "h-(--control-size) min-h-(--control-size) px-4 py-2",
        sm: "h-(--control-size) min-h-(--control-size) rounded-md px-3 text-sm",
        lg: "h-(--control-size) min-h-(--control-size) rounded-md px-6",
        icon: "size-(--control-size)",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />
    );
  },
);
Button.displayName = "Button";

export { Button, buttonVariants };
