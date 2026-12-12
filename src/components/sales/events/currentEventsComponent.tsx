'use client';

import debouce from 'lodash.debounce';
import moment from 'moment';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Col, Input, Row } from 'rsuite';

import { FULL_PAGE_CHART_BREAKPOINT } from '@/constants';
import { useGetTours } from '@/hooks/admin/useGetTours';
import { useWindowSize } from '@/hooks/common/useWindowSize';
import { useGetEvents } from '@/hooks/event/useGetEvents';
import { useCurrentUser } from '@/hooks/user/useCurrentUser';
import { useHasPermission } from '@/hooks/user/useHasPermission';
import { setReloadTours } from '@/lib/adminSelectionSlice';
import { setIsLoading } from '@/lib/globalSelectionSlice';
import {
  setDateRange,
  setEvents,
  setHideRevenue,
  setHideServiceFees as setHideServiceFeesSelection,
  setReloadEvents,
  setTours,
} from '@/lib/reportSelectionSlice';
import { IShirtData, ITicketData, ITicketSalesData, VipEvent } from '@/types/event';
import { GetEventsResponse, GetToursResponse } from '@/types/responses';
import { EnumPermission, User, UserReportSelection } from '@/types/user';
import { getPacificMoment, shouldRefreshEvent } from '@/utils/eventUtils';
import { eventOrderFeeColumns } from '@/utils/getEventOrderFees';
import getPurchaseDataFromEvents from '@/utils/getPurchaseData';
import getShirtDataFromEvents from '@/utils/getShirtData';
import getTicketDataFromEvents from '@/utils/getTicketDataFromEvents';

import type { RootState } from '../../../lib/store';
import EventMobileRow from '../../common/eventMobileRowComponent';
import EventRow from '../../common/eventRowComponent';
import TicketSalesChart from '../../common/ticketSalesChartComponent';
import WidgetBar from '../../common/widgets/widgetBarComponent';

export default function CurrentEvents() {
  const globalSelection = useSelector((state: RootState) => state.globalSelection);
  const currentReportSelection = useSelector((state: RootState) => state.reportSelection);
  const { getUser } = useCurrentUser();
  const [user, setUser] = useState<User | undefined>(undefined);
  const { userHasPermission } = useHasPermission();
  const { getEvents } = useGetEvents();
  const dispatch = useDispatch();
  const { getTours } = useGetTours();
  const router = useRouter();

  const [chartsHidden, setChartsHidden] = useState(true);
  const [hideRevItem, setHideRevItem] = useState(true);
  const [hideSellerRate, setHideSellerRate] = useState(false);
  const [hideServiceFees, setHideServiceFees] = useState(true);
  const windowSize = useWindowSize();
  const windowSizeJson = JSON.stringify(windowSize);
  const hideTicketChart = windowSize.width < FULL_PAGE_CHART_BREAKPOINT;
  const [searchTerm, setSearchTerm] = useState('');
  const [viewRevenueControls, setViewRevenueControls] = useState(false);
  const [viewRevenueData, setViewRevenueData] = useState(false);
  const [viewServiceFees, setViewServiceFees] = useState(false);
  const [viewExtendedFees, setViewExtendedFees] = useState(false);
  const [canCheckInTickets, setCanCheckInTickets] = useState(false);
  const [alwaysShowRevenue, setAlwaysShowRevenue] = useState(false);

  let ticketData: ITicketData | undefined = undefined;
  let shirtData: IShirtData | undefined = undefined;
  const vipEvents: VipEvent[] | undefined = currentReportSelection.currentEvents;
  let visibleEvents: VipEvent[] = [];
  let ticketSalesData: ITicketSalesData[] | undefined = undefined;
  let searchBarHidden = true;

  const debouncedResults = useMemo(() => debouce(setSearchTerm, 300), []);

  useEffect(() => {
    dispatch(setHideRevenue(true));
    dispatch(setHideServiceFeesSelection(true));
  }, [currentReportSelection.seller.sellerId, dispatch]);

  const getTicketData = (events: VipEvent[]): ITicketData | undefined => {
    if (!events || events.length === 0) {
      return undefined;
    }

    return getTicketDataFromEvents(events);
  };

  const getTicketSalesData = (events: VipEvent[]): ITicketSalesData[] | undefined => {
    if (!events || events.length === 0) {
      return undefined;
    }

    return getPurchaseDataFromEvents(events);
  };

  const getShirtData = (events: VipEvent[]): IShirtData | undefined => {
    if (!events || events.length === 0) {
      return undefined;
    }

    return getShirtDataFromEvents(events);
  };

  useEffect(() => {
    if (user === undefined) {
      const currentUser = getUser();
      if (currentUser !== undefined) {
        setUser(currentUser);
      }
    } else {
      const vRevenueControls = userHasPermission(user, EnumPermission.ViewRevenueControls);
      const vRevenueData = userHasPermission(user, EnumPermission.ViewRevenueData);
      setViewRevenueControls(vRevenueControls);
      setViewRevenueData(vRevenueData);
      setViewServiceFees(userHasPermission(user, EnumPermission.ViewServiceFees));
      setViewExtendedFees(userHasPermission(user, EnumPermission.ViewExtendedFees));
      setCanCheckInTickets(
        !user.disableCheckIn && userHasPermission(user, EnumPermission.CheckInUsers),
      );
      setAlwaysShowRevenue(vRevenueData && !vRevenueControls);
    }

    if (currentReportSelection.seller.sellerId > 0) {
      setHideSellerRate(currentReportSelection.seller.hideSellerRate ?? false);

      if (alwaysShowRevenue) {
        setHideRevItem(false);
      } else if (viewRevenueData === false) {
        setHideRevItem(true);
      } else {
        setHideRevItem(currentReportSelection.hideRevenue ?? true);
      }

      if (viewServiceFees) {
        setHideServiceFees(currentReportSelection.hideServiceFees ?? true);
      } else {
        setHideServiceFees(true);
      }

      if (currentReportSelection.reloadEvents) {
        setChartsHidden(true);
        dispatch(setReloadEvents(false));
        void getEvents(currentReportSelection).then((response: GetEventsResponse) => {
          if (!response.error) {
            if (response.events && response.events.length > 0) {
              dispatch(setEvents(response.events));
              if (!currentReportSelection.retainDateSelection) {
                const [firstEvent] = response.events;
                const lastEvent = response.events[response.events.length - 1];
                if (firstEvent && lastEvent) {
                  const start = moment(firstEvent.eventDate).unix();
                  const end = moment(lastEvent.eventDate).unix();
                  const selection: UserReportSelection = {
                    ...currentReportSelection,
                    end,
                    start,
                  };
                  dispatch(setDateRange(selection));
                }
              }
            } else {
              dispatch(setEvents([]));
            }
            if (currentReportSelection.reloadTours) {
              void getTours(currentReportSelection.seller.sellerId).then(
                (tourResponse: GetToursResponse) => {
                  if (!tourResponse.error && tourResponse.tours) {
                    dispatch(setTours(tourResponse.tours));
                  } else {
                    dispatch(setTours(undefined));
                  }
                  dispatch(setReloadTours(false));
                  dispatch(setIsLoading(false));
                  setChartsHidden(false);
                },
              );
            } else {
              dispatch(setIsLoading(false));
              setChartsHidden(false);
            }
          } else if (response.statusCode === 401 || response.statusCode === 422) {
            router.push('/logout');
          } else {
            dispatch(setEvents([]));
            dispatch(setIsLoading(false));
          }
        });
      } else if (shouldRefreshEvent(currentReportSelection?.currentEvents?.at(0))) {
        dispatch(setReloadEvents(true));
      }
    } else {
      dispatch(setIsLoading(false));
    }
    return () => {
      debouncedResults.cancel();
    };
  }, [
    currentReportSelection,
    dispatch,
    getEvents,
    alwaysShowRevenue,
    viewRevenueData,
    viewServiceFees,
    viewExtendedFees,
    user,
    debouncedResults,
    windowSizeJson,
    globalSelection.isLoading,
    getUser,
    userHasPermission,
    viewRevenueControls,
    getTours,
    router,
  ]);

  const filterEvents = (events: VipEvent[]) => {
    visibleEvents = [];
    if (events && events.length > 0) {
      if (currentReportSelection.selectedTourId && currentReportSelection.selectedTourId > 0) {
        visibleEvents = events.filter((evt) => !evt.isDeleted);
      } else {
        visibleEvents = events.filter(
          (evt) =>
            (currentReportSelection.showDeleted && evt.isDeleted) ||
            (currentReportSelection.showInactive && !evt.isActive && !evt.isDeleted) ||
            (currentReportSelection.showHidden && evt.isHidden) ||
            (!evt.isHidden &&
              !currentReportSelection.showDeleted &&
              !evt.isDeleted &&
              !currentReportSelection.showInactive &&
              evt.isActive),
        );
      }
    }

    let filteredEvents: VipEvent[] = visibleEvents ?? [];
    if (visibleEvents.length > 0 && searchTerm && searchTerm.length >= 2) {
      const srch = searchTerm.toLowerCase();
      filteredEvents = visibleEvents.filter(
        (evt) =>
          evt.title.toLowerCase().includes(srch) ||
          evt.venue?.name?.toLowerCase().includes(srch) ||
          evt.venue?.city?.toLowerCase().includes(srch) ||
          evt.venue?.state?.toLowerCase().includes(srch) ||
          evt.venue?.country?.countryName?.toLowerCase().includes(srch),
      );
    }
    return filteredEvents;
  };

  const rows = [];
  let totalEvents = 0;
  let totalTickets = 0;
  let totalTicketsComped = 0;
  let totalRevenueUsd = 0.0;
  let totalShirts = 0;
  let ticketsRefunded = 0;
  let revenueRefundedUsd = 0;
  let totalServiceFeesUsd = 0;
  let serviceFeesRefundedUsd = 0;
  let totalNetRevenueUsd = 0;
  let lastUpdated: moment.Moment | undefined = undefined;

  const isAdmin = user?.isAdmin ?? false;
  const hasNonUsaOrders = (vipEvents ?? []).some((x) => x.hasNonUsaOrders === true);

  if (vipEvents && vipEvents.length > 0) {
    let lastUpdatedUtc: moment.Moment = moment.utc([1970, 1, 1]);
    if (windowSize.isMobile || vipEvents.length > 10) {
      searchBarHidden = false;
    }
    const filteredEvents = filterEvents(vipEvents);

    totalEvents = filteredEvents.length;
    ticketData = getTicketData(filteredEvents);
    shirtData = getShirtData(filteredEvents);
    ticketSalesData = getTicketSalesData(filteredEvents);

    let i = 0;
    for (const evt of filteredEvents) {
      const key = `ev${i}`;
      if (windowSize.isMobile) {
        rows.push(
          <EventMobileRow
            key={key}
            VipEvent={evt}
            HideRevenue={hideRevItem}
            HideServiceFees={hideServiceFees}
            CanCheckInTickets={canCheckInTickets}
            IsAdmin={user?.isAdmin ?? false}
            HideSellerRate={hideSellerRate}
            ShowNonUsdColumns={hasNonUsaOrders && isAdmin}
            HideExtendedFees={!viewExtendedFees}
          />,
        );
      } else {
        rows.push(
          <EventRow
            key={key}
            VipEvent={evt}
            HideRevenue={hideRevItem}
            HideServiceFees={hideServiceFees}
            IsAdmin={user?.isAdmin ?? false}
            HideSellerRate={hideSellerRate}
            ShowNonUsdColumns={hasNonUsaOrders && isAdmin}
            HideExtendedFees={!viewExtendedFees}
          />,
        );
      }

      if (!evt.isDeleted) {
        totalTickets += evt.totalTickets ?? 0;
        totalTicketsComped += evt.numTicketsComped ?? 0;
        revenueRefundedUsd += evt.revenueRefundedUsd ?? 0;
        const eventRevenueUsd = (evt.totalRevenueUsd ?? 0) - (evt.revenueRefundedUsd ?? 0);
        const eventFeeUsd = eventRevenueUsd * (evt.sellerRatePercent ?? 0);
        const netRevenueUsd = eventRevenueUsd - eventFeeUsd;
        const serviceFeeRevenueUsd =
          (evt.totalServiceFeesUsd ?? 0) - (evt.serviceFeeRevenueRefundedUsd ?? 0);
        const numTicketsRefunded = evt.numTicketsRefunded ?? 0;
        const numShirtsSold = evt.totalShirts ?? 0;
        const eventServiceFeesRefundedUsd = evt.serviceFeeRevenueRefundedUsd ?? 0;

        totalRevenueUsd += eventRevenueUsd;
        totalNetRevenueUsd += netRevenueUsd;
        ticketsRefunded += numTicketsRefunded;
        totalShirts += numShirtsSold;
        serviceFeesRefundedUsd += eventServiceFeesRefundedUsd;
        totalServiceFeesUsd += serviceFeeRevenueUsd;

        const evtLastUpdated = moment.utc(evt.lastUpdate);
        if (evtLastUpdated.unix() > lastUpdatedUtc.unix()) {
          lastUpdatedUtc = evtLastUpdated;
        }
      }
      i += 1;
    }
    lastUpdated = getPacificMoment(lastUpdatedUtc);
  } else {
    lastUpdated = undefined;
  }

  const revClass = hideRevItem ? 'no-print' : '';

  return (
    <>
      <div>
        <div hidden={searchBarHidden || !visibleEvents || visibleEvents.length === 0}>
          <Input
            value={searchTerm ?? ''}
            onChange={setSearchTerm}
            className="search-text-input no-print"
            style={{ marginLeft: 10 }}
            placeholder="Search for events..."
          />
        </div>
        <WidgetBar
          TotalShows={totalEvents}
          TicketData={ticketData}
          TotalTickets={totalTickets + totalTicketsComped}
          ShirtData={shirtData}
          TotalShirts={totalShirts}
          TotalRevenue={totalRevenueUsd}
          HideRevenue={hideRevItem}
          TicketsRefunded={ticketsRefunded}
          TotalServiceFees={totalServiceFeesUsd}
          HideServiceFees={hideServiceFees}
          RevenueRefunded={revenueRefundedUsd}
          ServiceFeesRefunded={serviceFeesRefundedUsd}
          IsAdmin={user?.isAdmin ?? false}
          TotalNetRevenue={totalNetRevenueUsd}
          HideSellerRate={hideSellerRate}
        />
        <TicketSalesChart
          TicketSalesData={ticketSalesData}
          ChartsHidden={chartsHidden}
          HideRevenue={hideRevItem}
          HideMobile={hideTicketChart}
        />
        <Row className="results-container">
          <Col className="results-col">
            {visibleEvents && visibleEvents.length > 0 ? (
              <>
                <table className="resultsTable">
                  <thead hidden={windowSize.isMobile}>
                    <tr>
                      <th>Date</th>
                      <th>Title</th>
                      <th>Venue</th>
                      <th>Location</th>
                      <th>Event Status</th>
                      <th>Tickets Sold</th>
                      <th>Tickets Refunded</th>
                      <th>Tickets Comped</th>
                      <th className={revClass} hidden={!isAdmin || !hasNonUsaOrders || hideRevItem}>
                        Revenue
                      </th>
                      <th className={revClass} hidden={hideRevItem}>
                        Revenue (USD)
                      </th>
                      <th
                        className="no-print"
                        hidden={!isAdmin || !hasNonUsaOrders || hideServiceFees}
                      >
                        Service Fees
                      </th>
                      <th className="no-print" hidden={hideServiceFees}>
                        Service Fees (USD)
                      </th>
                      {!hideServiceFees &&
                        viewExtendedFees &&
                        eventOrderFeeColumns.map(([field, label]) => (
                          <th key={field} className="no-print">
                            {label}
                          </th>
                        ))}
                      <th className={revClass} hidden={hideRevItem || hideSellerRate}>
                        Net Revenue<span hidden={hideRevItem || !hasNonUsaOrders}> (USD)</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>{rows}</tbody>
                  <tfoot hidden={windowSize.isMobile}>
                    <tr>
                      <td colSpan={5}>Total</td>
                      <td className="pull-right">{totalTickets}</td>
                      <td className="pull-right">{ticketsRefunded}</td>
                      <td className="pull-right">{totalTicketsComped}</td>
                      <td
                        className={`pull-right ${revClass}`}
                        hidden={!isAdmin || !hasNonUsaOrders || hideRevItem}
                      >
                        &nbsp;
                      </td>
                      <td className={`pull-right ${revClass}`} hidden={hideRevItem}>
                        ${totalRevenueUsd.toFixed(2)}
                      </td>
                      <td
                        className="pull-right no-print"
                        hidden={!isAdmin || !hasNonUsaOrders || hideServiceFees}
                      >
                        &nbsp;
                      </td>
                      <td className="pull-right no-print" hidden={hideServiceFees}>
                        ${totalServiceFeesUsd.toFixed(2)}
                      </td>
                      {!hideServiceFees &&
                        viewExtendedFees &&
                        eventOrderFeeColumns.map(([field]) => (
                          <td key={field} className="no-print">
                            &nbsp;
                          </td>
                        ))}
                      <td
                        className={`pull-right ${revClass}`}
                        hidden={hideRevItem || hideSellerRate}
                      >
                        ${totalNetRevenueUsd.toFixed(2)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
                {lastUpdated && (
                  <div className="last-refresh no-print">
                    Last refreshed: {lastUpdated.format('M/DD/YYYY h:mm A zz')} (updates every 30
                    minutes)
                  </div>
                )}
              </>
            ) : (
              ''
            )}
            {(!visibleEvents || visibleEvents.length === 0) &&
            currentReportSelection.seller.sellerId > 0 ? (
              <Col className="no-events">No events found</Col>
            ) : (
              ''
            )}
          </Col>
        </Row>
      </div>
    </>
  );
}
