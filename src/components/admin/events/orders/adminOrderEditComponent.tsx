'use client';

import moment from 'moment';
import { useRouter } from 'next/navigation';
import { ReactElement, useCallback, useEffect, useState } from 'react';
import { FaArrowTurnDown } from 'react-icons/fa6';
import { useDispatch, useSelector } from 'react-redux';
import { toast } from 'react-toastify';
import { Button, Checkbox, Col, DatePicker, Input, Row, SelectPicker } from 'rsuite';
import { ItemDataType } from 'rsuite/esm/internals/types';

import PageHeader from '@/components/common/PageHeaderComponent';
import Textarea from '@/components/common/Textarea';
import { useRefundOrder } from '@/hooks/admin/useRefundOrder';
import { useRefundTicket } from '@/hooks/admin/useRefundTicket';
import { useUpdateOrder } from '@/hooks/admin/useUpdateOrder';
import { useGetOrderById } from '@/hooks/common/useGetOrderById';
import { useSetTicketsCheckedIn } from '@/hooks/order/useSetTicketsCheckedIn';
import { setAdminOrder, setMustSaveOrder, setReloadEvents } from '@/lib/adminSelectionSlice';
import { setIsLoading } from '@/lib/globalSelectionSlice';
import { RootState } from '@/lib/store';
import { EditProps } from '@/types/props';
import { GetOrderResponse, ModifyOrderResponse, ModifyTicketResponse } from '@/types/responses';
import { getOrderStatusText } from '@/utils/eventUtils';
import { getOrderEventPath } from '@/utils/ticketPartnerUtils';

import ConfirmationDialog from '../../../common/confirmationDialogComponent';

export default function AdminOrderEdit(props: EditProps) {
  const id: number | undefined = props.Id;
  const hasId = id !== undefined && id > 0;
  const currentAdminSelection = useSelector((state: RootState) => state.adminSelection);
  const dispatch = useDispatch();
  const { refundOrder } = useRefundOrder();
  const { refundTicket } = useRefundTicket();
  const { updateOrder } = useUpdateOrder();
  const { getOrderById } = useGetOrderById();
  const [markChargeback, setMarkChargeback] = useState<boolean>(false);
  const [refundServiceFees, setRefundServiceFees] = useState<boolean>(false);
  const { setTicketsCheckedIn } = useSetTicketsCheckedIn();
  const router = useRouter();
  const [selectedAction, setSelectedAction] = useState<string | null>(null);
  const [ticketIdList, setTicketIdList] = useState<number[]>([]);
  const allTicketIds: number[] =
    currentAdminSelection.selectedOrder?.tickets?.map((t) => t.ticketPartnerOrderTicketId) ?? [];

  const beforeOnUnload = (ev: BeforeUnloadEvent) => {
    ev.preventDefault();
    return ev;
  };

  const loadOrderById = useCallback(() => {
    if (!hasId) {
      return;
    }

    dispatch(setMustSaveOrder(false));
    dispatch(setIsLoading(true));
    void getOrderById(id).then((response: GetOrderResponse) => {
      setTicketIdList([]);
      if (response.order && !response.error) {
        dispatch(setAdminOrder(response.order));
      } else {
        toast.error(response.error);
      }
      dispatch(setIsLoading(false));
    });
  }, [dispatch, getOrderById, id]);

  useEffect(() => {
    const timeoutId = setTimeout(() => {
      if (hasId && currentAdminSelection.selectedOrder?.ticketPartnerOrderId !== id) {
        loadOrderById();
      }
    }, 300);
    return () => {
      clearTimeout(timeoutId);
    };
  }, [currentAdminSelection, dispatch, id, loadOrderById]);

  // A saved selection can belong to another order opened in a different tab.
  if (hasId && currentAdminSelection.selectedOrder?.ticketPartnerOrderId !== id) {
    return <p>Loading order...</p>;
  }

  const markDirty = () => {
    dispatch(setMustSaveOrder(true));
    if (id) {
      window.addEventListener('beforeunload', beforeOnUnload);
    }
  };

  const setPrice = (ticketId: number, newPrice: number) => {
    if (!currentAdminSelection.selectedOrder || !ticketId || isNaN(ticketId) || isNaN(newPrice)) {
      return;
    }
    const currentOrder = { ...currentAdminSelection.selectedOrder };
    let orderRevenue = 0;
    if (currentOrder.tickets && !currentOrder.isComped) {
      currentOrder.tickets = currentOrder.tickets.map((t) => {
        const ticket = { ...t };
        if (ticket.ticketPartnerOrderTicketId === ticketId) {
          ticket.price = newPrice;
          orderRevenue += newPrice;
        } else {
          orderRevenue += ticket.price ?? 0;
        }
        return ticket;
      });
    }

    if (currentOrder.revenue !== orderRevenue) {
      currentOrder.revenue = orderRevenue;
      currentOrder.revenueUsd = orderRevenue * currentOrder.exchangeRate;

      dispatch(setAdminOrder(currentOrder));

      markDirty();
    }
  };

  const setNotes = (newNote: string) => {
    if (!currentAdminSelection.selectedOrder) {
      return;
    }
    const currentOrder = { ...currentAdminSelection.selectedOrder };
    currentOrder.notes = newNote;
    dispatch(setAdminOrder(currentOrder));
    markDirty();
  };

  const goBack = (dismissToast: boolean = true) => {
    if (!hasId && dismissToast) {
      toast.dismiss();
    }
    dispatch(setMustSaveOrder(false));
    const path = hasId
      ? getOrderEventPath(currentAdminSelection.selectedOrder, currentAdminSelection.selectedEvent)
      : '/admin/events/orders/';
    router.push(path);
  };

  const confirmGoBack = () => {
    if (!currentAdminSelection?.mustSaveOrder) {
      goBack();
      return;
    }

    const message: string =
      'You have made changes to this order, are you sure you want to discard them and leave?';
    toast.warning(
      <ConfirmationDialog
        Message={message}
        ConfirmText="Yes"
        CancelText="No"
        OnConfirm={goBack}
        OnCancel={() => {
          toast.dismiss();
        }}
      />,
      {
        autoClose: false,
        closeOnClick: false,
        position: 'top-center',
      },
    );
  };

  const setIsActive = (isActive: boolean) => {
    if (!currentAdminSelection || !currentAdminSelection.selectedOrder) {
      return;
    }
    const currentOrder = { ...currentAdminSelection.selectedOrder };
    currentOrder.isActive = isActive;
    dispatch(setAdminOrder(currentOrder));
    markDirty();
  };

  const setIsDeleted = (isDeleted: boolean) => {
    if (!currentAdminSelection || !currentAdminSelection.selectedOrder) {
      return;
    }
    const currentOrder = { ...currentAdminSelection.selectedOrder };
    currentOrder.isDeleted = isDeleted;
    dispatch(setAdminOrder(currentOrder));
    markDirty();
  };

  const setIsComped = (isComped: boolean) => {
    if (!currentAdminSelection || !currentAdminSelection.selectedOrder) {
      return;
    }
    const currentOrder = { ...currentAdminSelection.selectedOrder };
    currentOrder.isComped = isComped;
    currentOrder.isDeleted = false;
    currentOrder.isActive = true;
    dispatch(setAdminOrder(currentOrder));
    markDirty();
  };

  const setIsManualTransfer = (isManualTransfer: boolean) => {
    if (!currentAdminSelection || !currentAdminSelection.selectedOrder) {
      return;
    }
    const currentOrder = { ...currentAdminSelection.selectedOrder };
    currentOrder.isManualTransfer = isManualTransfer;
    currentOrder.isDeleted = false;
    currentOrder.isActive = true;
    dispatch(setAdminOrder(currentOrder));
    markDirty();
  };

  const setServiceFee = (ticketId: number, newServiceFee: number) => {
    if (
      !currentAdminSelection.selectedOrder ||
      !ticketId ||
      isNaN(ticketId) ||
      isNaN(newServiceFee)
    ) {
      return;
    }
    const currentOrder = { ...currentAdminSelection.selectedOrder };
    let orderServiceFees = 0;
    if (currentOrder.tickets && !currentOrder.isComped) {
      currentOrder.tickets = currentOrder.tickets.map((t) => {
        const ticket = { ...t };
        if (ticket.ticketPartnerOrderTicketId === ticketId) {
          ticket.serviceFee = newServiceFee;
          orderServiceFees += newServiceFee;
        } else {
          orderServiceFees += ticket.serviceFee ?? 0;
        }
        return ticket;
      });
    }

    if (currentOrder.serviceFees !== orderServiceFees) {
      currentOrder.serviceFees = orderServiceFees;
      currentOrder.serviceFeesUsd = orderServiceFees * currentOrder.exchangeRate;

      dispatch(setAdminOrder(currentOrder));

      markDirty();
    }
  };

  const setTicketActive = (ticketId: number, isActive: boolean) => {
    if (!currentAdminSelection.selectedOrder || !ticketId || isNaN(ticketId)) {
      return;
    }
    const currentOrder = { ...currentAdminSelection.selectedOrder };
    if (currentOrder.tickets) {
      currentOrder.tickets = currentOrder.tickets.map((t) => {
        const ticket = { ...t };
        if (ticket.ticketPartnerOrderTicketId === ticketId) {
          ticket.isActive = isActive;
        }
        return ticket;
      });

      dispatch(setAdminOrder(currentOrder));

      markDirty();
    }
  };

  const setTicketCheckInStatus = (ticketId: number, isCheckedIn: boolean) => {
    if (!currentAdminSelection.selectedOrder || !ticketId || isNaN(ticketId)) {
      return;
    }
    const currentOrder = { ...currentAdminSelection.selectedOrder };
    if (currentOrder.tickets) {
      currentOrder.tickets = currentOrder.tickets.map((t) => {
        const ticket = { ...t };
        if (ticket.ticketPartnerOrderTicketId === ticketId) {
          ticket.isCheckedIn = isCheckedIn;
        }
        return ticket;
      });

      dispatch(setAdminOrder(currentOrder));

      markDirty();
    }
  };

  const setFirstName = (ticketId: number, firstName: string) => {
    if (!currentAdminSelection.selectedOrder || !ticketId || isNaN(ticketId)) {
      return;
    }
    const currentOrder = { ...currentAdminSelection.selectedOrder };
    if (currentOrder.tickets) {
      currentOrder.tickets = currentOrder.tickets.map((t) => {
        const ticket = { ...t };
        if (ticket.ticketPartnerOrderTicketId === ticketId) {
          ticket.attendeeFirstName = firstName;
        }
        return ticket;
      });

      dispatch(setAdminOrder(currentOrder));

      markDirty();
    }
  };

  const setLastName = (ticketId: number, lastName: string) => {
    if (!currentAdminSelection.selectedOrder || !ticketId || isNaN(ticketId)) {
      return;
    }
    const currentOrder = { ...currentAdminSelection.selectedOrder };
    if (currentOrder.tickets) {
      currentOrder.tickets = currentOrder.tickets.map((t) => {
        const ticket = { ...t };
        if (ticket.ticketPartnerOrderTicketId === ticketId) {
          ticket.attendeeLastName = lastName;
        }
        return ticket;
      });

      dispatch(setAdminOrder(currentOrder));

      markDirty();
    }
  };

  const setEmail = (ticketId: number, email: string) => {
    if (!currentAdminSelection.selectedOrder || !ticketId || isNaN(ticketId)) {
      return;
    }
    const currentOrder = { ...currentAdminSelection.selectedOrder };
    if (currentOrder.tickets) {
      currentOrder.tickets = currentOrder.tickets.map((t) => {
        const ticket = { ...t };
        if (ticket.ticketPartnerOrderTicketId === ticketId) {
          ticket.attendeeEmail = email;
        }
        return ticket;
      });

      dispatch(setAdminOrder(currentOrder));

      markDirty();
    }
  };

  const setPhone = (ticketId: number, phone: string) => {
    if (!currentAdminSelection.selectedOrder || !ticketId || isNaN(ticketId)) {
      return;
    }
    const currentOrder = { ...currentAdminSelection.selectedOrder };
    if (currentOrder.tickets) {
      currentOrder.tickets = currentOrder.tickets.map((t) => {
        const ticket = { ...t };
        if (ticket.ticketPartnerOrderTicketId === ticketId) {
          ticket.attendeePhone = phone;
        }
        return ticket;
      });

      dispatch(setAdminOrder(currentOrder));

      markDirty();
    }
  };

  const setShirtSize = (ticketId: number, shirtSize: string | undefined) => {
    if (!currentAdminSelection.selectedOrder || !ticketId || isNaN(ticketId)) {
      return;
    }
    const currentOrder = { ...currentAdminSelection.selectedOrder };
    if (currentOrder.tickets) {
      currentOrder.tickets = currentOrder.tickets.map((t) => {
        const ticket = { ...t };
        if (ticket.ticketPartnerOrderTicketId === ticketId) {
          ticket.shirtSize = shirtSize;
        }
        return ticket;
      });

      dispatch(setAdminOrder(currentOrder));

      markDirty();
    }
  };

  const setRefundOrChargebackDate = (ticketId: number, newDate: Date | null) => {
    if (!currentAdminSelection.selectedOrder || !ticketId || isNaN(ticketId)) {
      return;
    }
    const currentOrder = { ...currentAdminSelection.selectedOrder };
    if (!isNaN(ticketId) && currentOrder.tickets) {
      const refundDate = moment(newDate).format('YYYY-MM-DD');
      currentOrder.tickets = currentOrder.tickets.map((t) => {
        const ticket = { ...t };
        if (ticket.ticketPartnerOrderTicketId === ticketId) {
          if (ticket.isChargedBack) {
            ticket.chargebackDate = refundDate;
          } else if (ticket.isRefunded) {
            ticket.refundDate = refundDate;
          }
        }
        return ticket;
      });

      dispatch(setAdminOrder(currentOrder));

      markDirty();
    }
  };

  const cancelRefundTicket = () => {
    toast.dismiss();
  };

  const doRefundTicket = (refundTicketId: number, refundSvcFees: boolean) => {
    toast.dismiss();
    dispatch(setIsLoading(true));

    void refundTicket(refundTicketId, refundSvcFees).then((response: ModifyOrderResponse) => {
      const { success } = response;
      dispatch(setIsLoading(false));
      if (success) {
        toast.success('Refund succeeded');
        if (hasId) {
          loadOrderById();
        } else {
          dispatch(setAdminOrder(undefined));
          dispatch(setReloadEvents(true));
          goBack(false);
        }
      } else {
        toast.error('Refund failed');
      }
    });
  };

  const confirmRefundTicket = (ticketId: number) => {
    if (!currentAdminSelection.selectedOrder || !ticketId || isNaN(ticketId)) {
      return;
    }

    const ticket = currentAdminSelection.selectedOrder.tickets?.find(
      (x) => x.ticketPartnerOrderTicketId === ticketId,
    );
    if (!ticket) {
      toast.warning('Ticket not found');
      return;
    }

    if (currentAdminSelection.mustSaveOrder) {
      toast.warning('Must save changes to order before proceeding');
      return;
    }

    if ((ticket.price ?? 0) === 0) {
      toast.warning('Ticket price must be set and saved before attempting refund');
      return;
    }

    const message: string = 'By continuing, this ticket will be marked as refunded in full';
    toast.warning(
      <ConfirmationDialog
        Message={message}
        ConfirmText="Yes"
        CancelText="No"
        OnConfirm={() => doRefundTicket(ticketId, false)}
        OnCancel={cancelRefundTicket}
      />,
      {
        autoClose: false,
        closeOnClick: false,
        position: 'top-center',
      },
    );
  };

  const confirmRefundTicketWithServiceFees = (ticketId: number) => {
    if (!currentAdminSelection.selectedOrder || !ticketId || isNaN(ticketId)) {
      return;
    }

    const ticket = currentAdminSelection.selectedOrder.tickets?.find(
      (x) => x.ticketPartnerOrderTicketId === ticketId,
    );
    if (!ticket) {
      toast.warning('Ticket not found');
      return;
    }

    if (currentAdminSelection.mustSaveOrder) {
      toast.warning('Must save changes to order before proceeding');
      return;
    }

    if ((ticket.price ?? 0) === 0) {
      toast.warning('Ticket price must be set and saved before attempting refund');
      return;
    }

    const message: string =
      'By continuing, this ticket will be marked as refunded in full, including all service fees';
    toast.warning(
      <ConfirmationDialog
        Message={message}
        ConfirmText="Yes"
        CancelText="No"
        OnConfirm={() => doRefundTicket(ticketId, true)}
        OnCancel={cancelRefundTicket}
      />,
      {
        autoClose: false,
        closeOnClick: false,
        position: 'top-center',
      },
    );
  };

  const handleRefund = () => {
    toast.dismiss();
    if (!currentAdminSelection.selectedOrder) {
      return;
    }
    dispatch(setIsLoading(true));
    const orderId = currentAdminSelection.selectedOrder.ticketPartnerOrderId;
    void refundOrder(orderId, refundServiceFees, markChargeback).then(
      (response: ModifyOrderResponse) => {
        const { success } = response;
        dispatch(setIsLoading(false));
        if (success) {
          toast.success('Refund succeeded');
          if (hasId) {
            loadOrderById();
          } else {
            dispatch(setAdminOrder(undefined));
            dispatch(setReloadEvents(true));
            goBack(false);
          }
        } else {
          toast.error('Refund failed');
        }
      },
    );
  };

  const confirmDoRefund = () => {
    if (!currentAdminSelection.selectedOrder) {
      return;
    }

    if (currentAdminSelection.mustSaveOrder) {
      toast.warning('Must save changes to order before proceeding');
      return;
    }

    const missingPriceTicket = currentAdminSelection.selectedOrder?.tickets?.find(
      (x) => (x.price ?? 0) === 0,
    );
    if (missingPriceTicket !== undefined) {
      toast.warning(
        'One or more tickets have a zero price, please correct before attempting refund',
      );
      return;
    }

    let message: string = 'By continuing, this order will be marked as refunded in full';
    if (refundServiceFees) {
      message += ', including all service fees';
    }
    toast.warning(
      <ConfirmationDialog
        Message={message}
        ConfirmText="Yes"
        CancelText="No"
        OnConfirm={handleRefund}
        OnCancel={() => {
          toast.dismiss();
        }}
      />,
      {
        autoClose: false,
        closeOnClick: false,
        position: 'top-center',
      },
    );
  };

  const onSubmit = () => {
    if (!currentAdminSelection.selectedOrder) {
      return;
    }
    dispatch(setIsLoading(true));
    const currentOrder = { ...currentAdminSelection.selectedOrder };
    void updateOrder(currentOrder).then((results: ModifyOrderResponse) => {
      dispatch(setIsLoading(false));
      if (results.success && !results.error) {
        toast.success('Order updated successfully');
        if (hasId) {
          loadOrderById();
        } else {
          dispatch(setAdminOrder(undefined));
          dispatch(setReloadEvents(true));
          setTimeout(() => {
            goBack(false);
          }, 500);
        }
      } else {
        toast.error(results.error ?? 'Unknown error occurred while saving order');
      }
    });
  };

  const updateTicketIdList = (ticketId: number, addToList: boolean) => {
    let idList: number[] = ticketIdList ? [...ticketIdList] : [];
    if (!addToList && idList.includes(ticketId)) {
      idList = idList.filter((i) => i !== ticketId);
    } else if (addToList && !idList.includes(ticketId)) {
      idList.push(ticketId);
    }
    setTicketIdList(idList);
  };

  const selectAllTickets = (addToList: boolean) => {
    if (!allTicketIds) {
      return;
    }
    if (addToList) {
      setTicketIdList(allTicketIds);
    } else {
      setTicketIdList([]);
    }
  };

  const checkInTickets = (isCheckedIn: boolean) => {
    if (ticketIdList.length === 0) {
      return;
    }
    void setTicketsCheckedIn(ticketIdList, isCheckedIn).then((response: ModifyTicketResponse) => {
      if (response.success && !response.error) {
        const successMessage = isCheckedIn
          ? 'Tickets checked in successfully'
          : 'Tickets unchecked successfully';
        toast.success(successMessage);
        setTicketIdList([]);
        setSelectedAction(null);
        if (hasId) {
          loadOrderById();
        } else {
          dispatch(setAdminOrder(undefined));
          dispatch(setReloadEvents(true));
          setTimeout(() => {
            goBack(false);
          }, 500);
        }
      } else {
        let errorMessage = response.error;
        if (!errorMessage) {
          errorMessage = isCheckedIn
            ? 'Unexpected error occurred while checking in tickets'
            : 'Unexpected error occurred while unchecking tickets';
        }
        toast.error(errorMessage);
      }
    });
  };

  const handleBulkEdit = () => {
    toast.dismiss();
    if (ticketIdList.length === 0 || !selectedAction) {
      return;
    }

    switch (selectedAction) {
      case 'checkin':
        checkInTickets(true);
        break;
      case 'checkout':
        checkInTickets(false);
        break;
      default:
        break;
    }
  };

  const bulkEditConfirm = () => {
    if (ticketIdList.length === 0 || !selectedAction) {
      return;
    }

    let message = '';
    switch (selectedAction) {
      case 'checkin':
        message = `You are about to check in ${ticketIdList.length} tickets`;
        break;
      case 'checkout':
        message = `You are about to undo check-in for ${ticketIdList.length} tickets`;
        break;
      default:
        break;
    }

    if (!message) {
      return;
    }

    toast.warning(
      <ConfirmationDialog
        Message={message}
        ConfirmText="Yes"
        CancelText="No"
        OnConfirm={handleBulkEdit}
        OnCancel={() => {
          toast.dismiss();
        }}
      />,
      {
        autoClose: false,
        closeOnClick: false,
        position: 'top-center',
      },
    );
  };

  const pageHeader = 'Edit Order';
  const purchaseDate = currentAdminSelection.selectedOrder?.purchaseDate
    ? moment(currentAdminSelection.selectedOrder.purchaseDate).format('MM/DD/YYYY')
    : '';
  const purchaserName = `${currentAdminSelection.selectedOrder?.purchaserFirstName} ${currentAdminSelection.selectedOrder?.purchaserLastName}`;
  const eventDate = currentAdminSelection.selectedOrder?.eventDate
    ? moment(currentAdminSelection.selectedOrder.eventDate).format('MM/DD/YYYY')
    : '';
  const refundsDisabled =
    currentAdminSelection.selectedOrder?.numTickets === 0 ||
    (currentAdminSelection.selectedOrder?.hasRefunds &&
      currentAdminSelection.selectedOrder?.tickets?.find((x) => !x.isRefunded) === undefined);
  const chargebackDisabled =
    currentAdminSelection.selectedOrder?.numTickets === 0 ||
    (currentAdminSelection.selectedOrder?.hasChargebacks &&
      currentAdminSelection.selectedOrder?.tickets?.find((x) => !x.isChargedBack) === undefined);
  const chargebackTitle = chargebackDisabled ? 'Order has already been charged back' : '';
  const currencyAbbrev = currentAdminSelection.selectedOrder?.currencyAbbrev;
  const isActive = currentAdminSelection.selectedOrder?.isActive ?? false;
  const isManualTransfer = currentAdminSelection.selectedOrder?.isManualTransfer ?? false;
  const isDeleted = currentAdminSelection.selectedOrder?.isDeleted ?? false;
  const isComped = currentAdminSelection.selectedOrder?.isComped ?? false;
  const orderNumber = currentAdminSelection.selectedOrder?.originalOrderId ?? 'n/a';
  const purchaserEmail = currentAdminSelection.selectedOrder?.email ?? 'n/a';
  const purchaserPhone = currentAdminSelection.selectedOrder?.phone ?? 'n/a';

  const ticketRows: ReactElement[] = [];
  let hasRefunds = false;
  let hasChargebacks = false;
  if (
    currentAdminSelection.selectedOrder &&
    currentAdminSelection.selectedOrder.tickets &&
    currentAdminSelection.selectedOrder.tickets.length > 0
  ) {
    currentAdminSelection.selectedOrder.tickets.forEach((ticket) => {
      const ticketId = ticket.ticketPartnerOrderTicketId;
      let refundDate = undefined;
      if (ticket.isChargedBack) {
        hasChargebacks = true;
        refundDate = moment(ticket.chargebackDate).toDate();
      } else if (ticket.isRefunded) {
        hasRefunds = true;
        refundDate = moment(ticket.refundDate).toDate();
      }
      const ticketRow = (
        <tr key={`row_${ticketId}`}>
          <td>
            <Checkbox
              id={`tId_${ticketId}`}
              key={`tId_${ticketId}`}
              checked={ticketIdList.includes(ticketId)}
              onChange={(_, checked) => updateTicketIdList(ticketId, checked)}
            />
          </td>
          <td>{ticket.ticketPartnerOrderTicketId}</td>
          <td>{ticket.ticketType}</td>
          <td>
            {isComped ? (
              <Input
                id={`fName_${ticketId}`}
                key={`fName_${ticketId}`}
                value={ticket.attendeeFirstName ?? ''}
                onChange={(value) => setFirstName(parseInt(`${ticketId}`), value)}
              />
            ) : (
              ticket.attendeeFirstName
            )}
          </td>
          <td>
            {isComped ? (
              <Input
                id={`lName_${ticketId}`}
                key={`lName_${ticketId}`}
                value={ticket.attendeeLastName ?? ''}
                onChange={(value) => setLastName(parseInt(`${ticketId}`), value)}
              />
            ) : (
              ticket.attendeeLastName
            )}
          </td>
          <td hidden={!isComped}>
            <Input
              id={`phone_${ticketId}`}
              key={`phone_${ticketId}`}
              value={ticket.attendeePhone ?? ''}
              onChange={(value) => setPhone(parseInt(`${ticketId}`), value)}
            />
          </td>
          <td hidden={!isComped}>
            <Input
              id={`email_${ticketId}`}
              key={`email_${ticketId}`}
              value={ticket.attendeeEmail ?? ''}
              onChange={(value) => setEmail(parseInt(`${ticketId}`), value)}
            />
          </td>
          <td>
            {isComped ? (
              <SelectPicker
                id={`shirt_${ticketId}`}
                key={`shirt_${ticketId}`}
                data={[
                  { label: '-- Select One --', value: '' },
                  { label: 'XS', value: 'XS' },
                  { label: 'S', value: 'S' },
                  { label: 'M', value: 'M' },
                  { label: 'L', value: 'L' },
                  { label: 'XL', value: 'XL' },
                  { label: 'XXL', value: 'XXL' },
                  { label: 'XXXL', value: 'XXXL' },
                ]}
                defaultValue={ticket.shirtSize}
                searchable={false}
                cleanable={false}
                onChange={(value) => setShirtSize(parseInt(`${ticketId}`), value ?? undefined)}
              />
            ) : ticket.shirtSize ? (
              ticket.shirtSize
            ) : (
              'n/a'
            )}
          </td>
          <td hidden={isComped}>
            <Input
              id={`price_${ticketId}`}
              key={`price_${ticketId}`}
              disabled={ticket.isRefunded || ticket.isChargedBack}
              value={ticket.price?.toFixed(2)}
              type="number"
              step={0.25}
              onChange={(value) => setPrice(parseInt(`${ticketId}`), parseFloat(value))}
            />
          </td>
          <td hidden={isComped}>
            <Input
              id={`serviceFee_${ticketId}`}
              key={`serviceFee_${ticketId}`}
              disabled={ticket.isRefunded || ticket.isChargedBack}
              value={ticket.serviceFee?.toFixed(2)}
              type="number"
              step={0.25}
              onChange={(value) => setServiceFee(parseInt(`${ticketId}`), parseFloat(value))}
            />
          </td>
          <td hidden={isComped || (!hasChargebacks && !hasRefunds)}>
            <DatePicker
              id={`rcDate_${ticketId}`}
              key={`rcDate_${ticketId}`}
              format="M/d/yyyy"
              onSelect={(newDate: Date | null) =>
                setRefundOrChargebackDate(parseInt(`${ticketId}`), newDate)
              }
              value={refundDate}
              oneTap
              cleanable={false}
            />
          </td>
          <td style={{ textAlign: 'center' }} hidden={isComped}>
            <Checkbox
              id={`checkin_${ticketId}`}
              key={`checkin_${ticketId}`}
              disabled={ticket.isRefunded || ticket.isChargedBack}
              defaultChecked={ticket.isActive && ticket.isCheckedIn}
              onChange={(_, checked) => setTicketCheckInStatus(parseInt(`${ticketId}`), checked)}
            />
          </td>
          <td style={{ textAlign: 'center' }} hidden={isComped}>
            <Checkbox
              id={`active_${ticketId}`}
              key={`active_${ticketId}`}
              disabled={ticket.isRefunded || ticket.isChargedBack}
              defaultChecked={ticket.isActive}
              onChange={(_, checked) => setTicketActive(parseInt(`${ticketId}`), checked)}
            />
          </td>
          <td hidden={isComped}>
            <Button
              title={`Refund ticket # ${ticket.ticketPartnerOrderTicketId}`}
              disabled={ticket.isRefunded || ticket.isChargedBack}
              id={`refund_${ticketId}`}
              key={`refund_${ticketId}`}
              onClick={() => confirmRefundTicket(parseInt(`${ticketId}`))}
            >
              Refund Ticket
            </Button>
            <Button
              title={`Refund ticket # ${ticket.ticketPartnerOrderTicketId} with service fees`}
              disabled={ticket.isRefunded || ticket.isChargedBack}
              id={`refundSf_${ticketId}`}
              key={`refundSf_${ticketId}`}
              onClick={() => confirmRefundTicketWithServiceFees(parseInt(`${ticketId}`))}
            >
              Refund Ticket With Service Fees
            </Button>
          </td>
        </tr>
      );
      ticketRows.push(ticketRow);
    });
  }

  if (ticketRows.length === 0) {
    ticketRows.push(
      <tr key="tr-empty">
        <td colSpan={2}>n/a</td>
      </tr>,
    );
  }

  const actions = [
    {
      label: 'Check In',
      value: 'checkin',
    },
    {
      label: 'Undo check-in',
      value: 'checkout',
    },
  ];

  const actionList: ItemDataType<string>[] = actions.map((action) => ({
    label: action.label,
    value: action.value,
  }));

  return (
    <>
      <PageHeader pageTitle={pageHeader} />
      <Col
        xs={24}
        className="admin-container"
        hidden={currentAdminSelection.selectedOrder === undefined}
      >
        <Row>
          <Col className="form-header">
            <span className="title">Event:</span> {currentAdminSelection.selectedOrder?.eventTitle}
            <br />
            <span className="title">Event Date:</span> {eventDate}
            <br />
          </Col>
        </Row>
        <Row>
          <Col className="form-header">
            <span className="title">Order #:</span> {orderNumber}
            <br />
            <span className="title">Purchase Date:</span> {purchaseDate}
            <br />
            <span className="title">Order Status:</span>{' '}
            {getOrderStatusText(currentAdminSelection.selectedOrder)}
            <br />
            <span className="title">Purchaser Name:</span> {purchaserName}
            <br />
            <span className="title">Purchaser Email:</span> {purchaserEmail}
            <br />
            <span className="title">Purchaser Phone:</span> {purchaserPhone}
            <br />
            <span className="title">Number Tickets Sold:</span>{' '}
            {currentAdminSelection.selectedOrder?.numTickets}
            <br />
            <div hidden={!currentAdminSelection.selectedOrder || currencyAbbrev === 'USD'}>
              <span className="title">Exchange Rate:</span>{' '}
              {currentAdminSelection.selectedOrder?.exchangeRate} <br />
              <span className="title">Ticket Revenue {currencyAbbrev}:</span>{' '}
              {(currentAdminSelection.selectedOrder?.revenue ?? 0).toFixed(2)} <br />
              <span className="title">Service Fee Revenue {currencyAbbrev}:</span>{' '}
              {(currentAdminSelection.selectedOrder?.serviceFees ?? 0).toFixed(2)} <br />
            </div>
            <span className="title">Ticket Revenue (USD):</span>{' '}
            {(currentAdminSelection.selectedOrder?.revenueUsd ?? 0).toFixed(2)}
            <br />
            <br />
            <span className="title">Fee Data:</span> <br />
            <span className="title">Service Fee Revenue (USD):</span>{' '}
            {(currentAdminSelection.selectedOrder?.serviceFeesUsd ?? 0).toFixed(2)}
            <br />
            <span className="title">TS Processing Fee (USD):</span>{' '}
            {Number(currentAdminSelection.selectedOrder?.partnerProcessingFee ?? 0).toFixed(2)}
            <br />
            <span className="title">Stripe Processing Fee (USD):</span>{' '}
            {Number(currentAdminSelection.selectedOrder?.stripeProcessingFee ?? 0).toFixed(2)}
            <br />
            <span className="title">Insurance (USD):</span>{' '}
            {Number(currentAdminSelection.selectedOrder?.insurance ?? 0).toFixed(2)}
            <br />
            <span className="title">Radar Fee (USD):</span>{' '}
            {Number(currentAdminSelection.selectedOrder?.radarFee ?? '0').toFixed(2)}
            <br />
            <span className="title">Net Service Fees (USD):</span>{' '}
            {Number(currentAdminSelection.selectedOrder?.netServiceFees ?? '0').toFixed(2)}
            <br />
          </Col>
        </Row>
        <Row
          hidden={
            !currentAdminSelection.selectedOrder ||
            !(
              currentAdminSelection.selectedOrder.hasRefunds ||
              currentAdminSelection.selectedOrder.hasChargebacks
            )
          }
        >
          <Col className="form-header">
            <span className="title">Number Tickets Refunded:</span>{' '}
            {currentAdminSelection.selectedOrder?.numTicketsRefunded}
            <br />
            <div
              hidden={
                !currentAdminSelection.selectedOrder ||
                currentAdminSelection.selectedOrder.currencyAbbrev === 'USD'
              }
            >
              <span className="title">Ticket Revenue Refunded:</span>{' '}
              {(currentAdminSelection.selectedOrder?.revenueRefunded ?? 0).toFixed(2)} <br />
              <span className="title">Service Fee Revenue Refunded:</span>{' '}
              {(currentAdminSelection.selectedOrder?.serviceFeeRevenueRefunded ?? 0).toFixed(2)}{' '}
              <br />
            </div>
            <span className="title">Ticket Revenue Refunded (USD):</span>{' '}
            {(currentAdminSelection.selectedOrder?.revenueRefundedUsd ?? 0).toFixed(2)}
            <br />
            <span className="title">Service Fee Revenue Refunded (USD):</span>{' '}
            {(currentAdminSelection.selectedOrder?.serviceFeeRevenueRefundedUsd ?? 0).toFixed(2)}
            <br />
          </Col>
        </Row>
        <Row>
          <Col xs={24}>
            <span>Notes:</span>
            <Textarea
              className="form-control-half"
              rows={3}
              id="userNotes"
              onChange={(e) => setNotes(e)}
              value={currentAdminSelection.selectedOrder?.notes ?? ''}
            />
          </Col>
        </Row>
        <Row>
          <Col>
            <Checkbox
              checked={isActive && !isDeleted}
              disabled={isDeleted || isComped}
              onChange={(_, checked) => setIsActive(checked)}
            >
              Is Active?
            </Checkbox>
            <Checkbox
              checked={isDeleted}
              disabled={isComped}
              onChange={(_, checked) => setIsDeleted(checked)}
            >
              Is Deleted?
            </Checkbox>
            <Checkbox checked={isComped} onChange={(_, checked) => setIsComped(checked)}>
              Is Comped?
            </Checkbox>
            <Checkbox
              checked={isManualTransfer}
              onChange={(_, checked) => setIsManualTransfer(checked)}
            >
              Is Manual Transfer?
            </Checkbox>
          </Col>
        </Row>
        <Row>
          <Col>
            <h5>Tickets</h5>
          </Col>
        </Row>
        <Row hidden={allTicketIds.length === 0}>
          <Col className="bulk-arrow-row">
            <div>
              <FaArrowTurnDown className="bulk-arrow" />
            </div>
            <div>With selected:</div>
            <div>
              <SelectPicker
                className="bulk-select"
                value={selectedAction}
                data={actionList}
                size="lg"
                onChange={(a) => setSelectedAction(a)}
                cleanable={true}
                menuAutoWidth={true}
                onClean={() => setSelectedAction(null)}
              />
            </div>
            <div>
              <Button onClick={bulkEditConfirm}>Update</Button>
            </div>
          </Col>
        </Row>
        <Row>
          <Col xs={24}>
            <table className="ticket-table">
              <thead>
                <tr>
                  <th>
                    <Checkbox
                      id={`tId_selectAll`}
                      checked={
                        allTicketIds.length > 0 && ticketIdList.length === allTicketIds.length
                      }
                      onChange={(_, checked) => selectAllTickets(checked)}
                    />
                  </th>
                  <th>Ticket Id</th>
                  <th>Ticket Type</th>
                  <th>Attendee First Name</th>
                  <th>Attendee Last Name</th>
                  <th hidden={!isComped}>Attendee Phone</th>
                  <th hidden={!isComped}>Attendee Email</th>
                  <th>Shirt Size</th>
                  <th hidden={isComped}>Price</th>
                  <th hidden={isComped}>Service Fees</th>
                  <th hidden={isComped || (!hasChargebacks && !hasRefunds)}>
                    {hasChargebacks ? 'Chargeback Date' : 'Refund Date'}
                  </th>
                  <th hidden={isComped}>Checked-in</th>
                  <th hidden={isComped}>Active</th>
                  <th hidden={isComped}>&nbsp;</th>
                </tr>
              </thead>
              <tbody>{ticketRows}</tbody>
            </table>
          </Col>
        </Row>
        <Row className="refund-section-header" hidden={refundsDisabled || isComped}>
          <Col>
            <h5>Process Refunds</h5>
          </Col>
        </Row>
        <Row className="refund-section" hidden={refundsDisabled || isComped}>
          <Col>
            <Button className="form-control-float" onClick={confirmDoRefund}>
              Refund All Tickets
            </Button>
            <Checkbox
              disabled={chargebackDisabled}
              title={chargebackTitle}
              className="form-control-float"
              checked={markChargeback}
              onChange={(_, checked) => setMarkChargeback(checked)}
            >
              Mark as chargeback?
            </Checkbox>
            <Checkbox
              className="form-control-float"
              checked={refundServiceFees}
              onChange={(_, checked) => setRefundServiceFees(checked)}
            >
              Refund service fees?
            </Checkbox>
          </Col>
        </Row>
        <Row>
          <Col>
            <Button onClick={onSubmit}>Submit</Button>{' '}
            <Button hidden={hasId} onClick={confirmGoBack}>
              Back
            </Button>
          </Col>
        </Row>
      </Col>
    </>
  );
}
