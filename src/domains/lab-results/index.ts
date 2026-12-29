export {
  RESULT_STATUSES, MAX_NOTE, COMMUNICATION_CHANNELS, nextStatus, parseLabResults, buildQueue, buildAdvance, formatValue, isOpenCritical,
  type ResultStatus, type CommunicationChannel, type LabResultItem, type LabResultRecord, type QueueRow, type AdvanceRequest, type AdvanceBuild, type ParseOutcome,
} from './model/labResultQueue'
export { peranMeja, bolehLangkah, type PeranMeja } from './model/staffCapability'
export { draftOf, editDraft, clearDraft, type CommunicationDraft, type CommunicationDrafts } from './model/communicationDrafts'
