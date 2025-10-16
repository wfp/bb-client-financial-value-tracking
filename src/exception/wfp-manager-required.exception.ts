export class WfpManagerRequiredException extends Error {
    constructor() {
        super('Transaction should include WFP manager');
        this.name = 'WfpManagerRequiredException';
    }
}
