import { useRef, useState } from 'react';
import type { Id } from 'react-toastify';
import { toast } from 'react-toastify';

export default function useLoading() {
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const toastID = useRef<Id | null>(null);

  const onStart = (message: string | null, useToast: boolean = true) => {
    setIsLoading(true);
    if (useToast) toastID.current = toast.loading(message);
  };

  const onFinish = (message: string, isSuccess: boolean = true) => {
    setIsLoading(false);
    if (toastID.current) {
      toast.update(toastID.current, {
        render: message,
        type: isSuccess ? 'success' : 'error',
        autoClose: 2000,
        isLoading: false,
        draggable: true
      });
      toastID.current = null;
    }
  };

  const onError = (message: string, isAutoClose: boolean = true) => {
    if (toastID.current) {
      setIsLoading(false);
      toast.update(toastID.current, {
        render: message,
        type: 'error',
        autoClose: isAutoClose ? 2000 : false,
        isLoading: false,
        draggable: true
      });
      toastID.current = null;
      return;
    }
    toast.error(message, {
      autoClose: isAutoClose ? 2000 : false,
      isLoading: false,
      draggable: true
    });
  };

  const onSuccess = (message: string, isAutoClose: boolean = true) => {
    toast.success(message, {
      autoClose: isAutoClose ? 2000 : false,
      isLoading: false,
      draggable: true
    });
  };

  return { isLoading, onStart, onFinish, onError, onSuccess };
}
