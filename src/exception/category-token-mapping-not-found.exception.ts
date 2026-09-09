/** Thrown when a category has no entry in the configured categoryToTokenId mapping. */
export class CategoryTokenMappingNotFoundException extends Error {
    constructor(category: string) {
        super(`No token ID mapping found for category: ${category}`);
        this.name = CategoryTokenMappingNotFoundException.name;
    }
}
