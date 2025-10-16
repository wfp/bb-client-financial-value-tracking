export class CategoryTokenMappingNotFoundException extends Error {
    constructor(category: string) {
        super(`No token ID mapping found for category: ${category}`);
        this.name = CategoryTokenMappingNotFoundException.name;
    }
}
