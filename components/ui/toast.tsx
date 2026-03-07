"use client";

import { useEffect } from "react";
import { cn } from "@/lib/utils";

interface ToastProps {
  message: string;
  onClose: () => void;
  duration?: number;
  variant?: "default" | "destructive";
  className?: string;
}

export function Toast({
  message,
  onClose,
  duration = 4000,
  variant = "default",
  className,
}: ToastProps) {
  useEffect(() => {
    const timer = setTimeout(onClose, duration);
    return () => clearTimeout(timer);
  }, [duration, onClose]);

  return (
    <div
      role="alert"
      className={cn(
        "fixed bottom-20 left-1/2 z-[100] -translate-x-1/2 rounded-lg px-4 py-3 text-sm shadow-lg",
        variant === "destructive"
          ? "bg-destructive text-destructive-foreground"
          : "bg-popover text-popover-foreground border",
        className
      )}
    >
      {message}
    </div>
  );
}
