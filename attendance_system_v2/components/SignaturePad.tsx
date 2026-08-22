'use client';

import React, { useRef, useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { RefreshCw, Check } from 'lucide-react';
import { toast } from 'sonner';

interface SignaturePadProps {
    onSave: (base64Png: string) => void;
    onCancel?: () => void;
    isSubmitting?: boolean;
}

export default function SignaturePad({ onSave, onCancel, isSubmitting = false }: SignaturePadProps) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const containerRef = useRef<HTMLDivElement | null>(null);
    const [isDrawing, setIsDrawing] = useState(false);
    const [hasDrawn, setHasDrawn] = useState(false);
    const lastPos = useRef({ x: 0, y: 0 });

    // Handle canvas sizing dynamically on mount to be fully responsive
    useEffect(() => {
        const canvas = canvasRef.current;
        const container = containerRef.current;
        if (!canvas || !container) return;

        // Set canvas resolution to match its displayed bounding box
        const rect = container.getBoundingClientRect();
        canvas.width = rect.width;
        canvas.height = 200; // Fixed visual height

        // Initial setup for the 2D context
        const ctx = canvas.getContext('2d');
        if (ctx) {
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.strokeStyle = '#1e1b4b'; // Dark Indigo pen
            ctx.lineWidth = 3.5;
        }

        // Prevent scrolling on touch devices when drawing inside the canvas container
        const preventScroll = (e: TouchEvent) => {
            if (e.target === canvas) {
                e.preventDefault();
            }
        };
        document.body.addEventListener('touchstart', preventScroll, { passive: false });
        document.body.addEventListener('touchmove', preventScroll, { passive: false });

        return () => {
            document.body.removeEventListener('touchstart', preventScroll);
            document.body.removeEventListener('touchmove', preventScroll);
        };
    }, []);

    // Get exact cursor/finger coordinates relative to canvas
    const getPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
        const canvas = canvasRef.current;
        if (!canvas) return { x: 0, y: 0 };
        const rect = canvas.getBoundingClientRect();
        return {
            x: e.clientX - rect.left,
            y: e.clientY - rect.top
        };
    };

    // Drawing Handlers using Pointer Events (combines Mouse and Touch)
    const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
        e.preventDefault();
        const pos = getPos(e);
        lastPos.current = pos;
        setIsDrawing(true);
        setHasDrawn(true);

        const canvas = canvasRef.current;
        const ctx = canvas?.getContext('2d');
        if (ctx) {
            ctx.beginPath();
            ctx.moveTo(pos.x, pos.y);
            // Draw a single dot on down press
            ctx.lineTo(pos.x + 0.1, pos.y + 0.1);
            ctx.stroke();
        }
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
        if (!isDrawing) return;
        e.preventDefault();
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext('2d');
        if (ctx) {
            const pos = getPos(e);
            ctx.beginPath();
            ctx.moveTo(lastPos.current.x, lastPos.current.y);
            ctx.lineTo(pos.x, pos.y);
            ctx.stroke();
            lastPos.current = pos;
        }
    };

    const handlePointerUp = () => {
        setIsDrawing(false);
    };

    const handleClear = () => {
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext('2d');
        if (canvas && ctx) {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            setHasDrawn(false);
        }
    };

    // Bounding-box scan algorithm to trim transparent surrounding pixels
    const getTrimmedDataUrl = (canvas: HTMLCanvasElement): string | null => {
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;

        const width = canvas.width;
        const height = canvas.height;
        const imgData = ctx.getImageData(0, 0, width, height);
        const pixels = imgData.data;

        let minX = width;
        let minY = height;
        let maxX = -1;
        let maxY = -1;

        // Scan alpha channel to find bounding box of drawing
        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                const alphaIndex = (y * width + x) * 4 + 3;
                const alpha = pixels[alphaIndex];
                if (alpha > 0) {
                    if (x < minX) minX = x;
                    if (x > maxX) maxX = x;
                    if (y < minY) minY = y;
                    if (y > maxY) maxY = y;
                }
            }
        }

        // If nothing was drawn, return null
        if (maxX === -1) return null;

        // Create temporary canvas with the cropped size
        const trimWidth = maxX - minX + 1;
        const trimHeight = maxY - minY + 1;
        
        // Add a small padding (e.g. 5px) to prevent cutting edges
        const padding = 6;
        const paddedWidth = trimWidth + padding * 2;
        const paddedHeight = trimHeight + padding * 2;

        const tempCanvas = document.createElement('canvas');
        tempCanvas.width = paddedWidth;
        tempCanvas.height = paddedHeight;
        
        const tempCtx = tempCanvas.getContext('2d');
        if (!tempCtx) return null;

        // Copy cropped area from original canvas
        tempCtx.drawImage(
            canvas,
            minX, minY, trimWidth, trimHeight,
            padding, padding, trimWidth, trimHeight
        );

        return tempCanvas.toDataURL('image/png');
    };

    const handleSubmit = () => {
        const canvas = canvasRef.current;
        if (!canvas || !hasDrawn) {
            toast.error("Please provide a signature first.");
            return;
        }

        const trimmedUrl = getTrimmedDataUrl(canvas);
        if (!trimmedUrl) {
            toast.error("Please draw a valid signature.");
            return;
        }

        onSave(trimmedUrl);
    };

    return (
        <div className="space-y-4">
            <div className="text-center">
                <h3 className="text-lg font-bold text-foreground">Provide Your Signature</h3>
                <p className="text-xs text-muted-foreground">Draw inside the box to complete attendance</p>
            </div>

            <div 
                ref={containerRef}
                className="w-full border-2 border-dashed border-muted-foreground/30 hover:border-primary/50 transition-colors rounded-2xl overflow-hidden bg-white/70 dark:bg-zinc-950/70"
                style={{ touchAction: 'none' }}
            >
                <canvas
                    ref={canvasRef}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerLeave={handlePointerUp}
                    className="w-full cursor-crosshair block"
                    style={{ height: '200px' }}
                />
            </div>

            <div className="flex gap-3">
                <Button
                    type="button"
                    variant="outline"
                    onClick={handleClear}
                    disabled={isSubmitting || !hasDrawn}
                    className="flex-1 rounded-xl h-12"
                >
                    <RefreshCw className="mr-2 h-4 w-4" />
                    Clear
                </Button>
                
                <Button
                    type="button"
                    onClick={handleSubmit}
                    disabled={isSubmitting || !hasDrawn}
                    className="flex-1 rounded-xl h-12 bg-primary text-primary-foreground font-semibold"
                >
                    {isSubmitting ? (
                        <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                    ) : (
                        <>
                            <Check className="mr-2 h-4 w-4" />
                            Submit
                        </>
                    )}
                </Button>
            </div>

            {onCancel && (
                <button
                    type="button"
                    onClick={onCancel}
                    disabled={isSubmitting}
                    className="w-full text-center text-xs text-muted-foreground hover:underline"
                >
                    Cancel signature and return
                </button>
            )}
        </div>
    );
}
