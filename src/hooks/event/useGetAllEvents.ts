import { GetCsvResponse, GetEventsResponse } from '@/types/responses';

import { eventService } from '../../services';

export const useGetAllEvents = () => {
  const getAllEvents = async (
    start: number,
    end: number,
    sellerId: number = 0,
  ): Promise<GetEventsResponse> => await eventService.getAllEvents(start, end, sellerId);

  const getEventSummaryCsv = async (
    sellerId: number,
    showServiceFees: boolean,
    showRevenueData: boolean,
    showExtendedFees: boolean = false,
  ): Promise<GetCsvResponse> =>
    await eventService.getEventSummaryCsv(
      sellerId,
      showServiceFees,
      showRevenueData,
      showExtendedFees,
    );

  const getCustomerDataCsv = async (
    sellerId: number,
    showServiceFees: boolean,
    showRevenueData: boolean,
    showExtendedFees: boolean = false,
  ): Promise<GetCsvResponse> =>
    await eventService.getCustomerDataCsv(
      sellerId,
      showServiceFees,
      showRevenueData,
      showExtendedFees,
    );

  return { getAllEvents, getEventSummaryCsv, getCustomerDataCsv };
};
